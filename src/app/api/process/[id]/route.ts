import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getUserRole } from '@/lib/supabase/auth'
import { getR2ObjectBuffer, getR2ObjectSize } from '@/lib/r2/client'
import { parseDocument, getFileTypeFromExtension, SupportedFileType } from '@/lib/document-processor'
import { chunkText } from '@/lib/document-processor/chunker'
import { embedTexts } from '@/lib/llm/hf-embeddings'
import { canManageDocument } from '@/lib/documents/access'
import { retrievalMode } from '@/lib/retrieval/keyword-core'
import { USER_MAX_CHUNKS, checkActualSize } from '@/lib/documents/limits'
import type { Document } from '@/types/database.types'

export const maxDuration = 60

/** 한 번 호출에서 임베딩에 쓰는 시간. 넘으면 진행 상황을 돌려주고 다음 호출이 이어간다. */
const EMBED_BUDGET_MS = 35_000
const EMBED_BATCH = 8
const INSERT_BATCH = 100

/**
 * POST /api/process/[id] — 문서 처리 (이어하기 방식)
 *
 * 함수 실행 시간 제한(60초) 안에 큰 문서를 끝낼 수 없으므로 두 단계로 나눈다.
 *   1) 준비: 원본 추출 → 조각 나누기 → 조각을 embedding NULL 로 저장 (첫 호출에서 한 번)
 *   2) 임베딩: 비어 있는 조각을 8개씩 채운다. 시간 예산을 넘으면 { status: 'processing' } 반환.
 * 화면은 status 가 'ready' 가 될 때까지 이 주소를 다시 호출한다. 중간에 끊겨도 남은 조각부터 이어간다.
 */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })

  const db = createAdminClient()
  const { data } = await db.from('documents').select('*').eq('id', id).maybeSingle()
  const doc = data as Document | null
  const role = await getUserRole(user.id)

  if (!doc || !canManageDocument(doc, user.id, role)) {
    return NextResponse.json({ error: '문서를 찾을 수 없습니다.' }, { status: 404 })
  }
  if (doc.status === 'ready') {
    return NextResponse.json({ status: 'ready', done: doc.chunk_count ?? 0, total: doc.chunk_count ?? 0 })
  }

  const startedAt = Date.now()
  const isPersonal = doc.scope !== 'shared'
  let truncated = false

  try {
    // status 갱신은 updated_at 도 올려 "진행 중"임을 표시한다.
    await db.from('documents').update({ status: 'processing', error_message: null }).eq('id', id)

    // ── 1) 준비 (chunk_count 가 비어 있으면 아직 조각을 만들지 않은 문서) ──────────
    let total = doc.chunk_count
    if (total == null) {
      // 본문을 메모리에 올리기 전에 HEAD 로 실제 크기를 먼저 검증한다(OOM 방지).
      const remoteSize = await getR2ObjectSize(doc.r2_key)
      if (remoteSize != null) {
        const preCheck = checkActualSize(
          isPersonal ? 'personal' : 'shared',
          Number(doc.file_size_bytes),
          remoteSize
        )
        if (!preCheck.ok) throw new Error(preCheck.message)
      }

      const buffer = await getR2ObjectBuffer(doc.r2_key)

      // 업로드 주소 발급 때의 크기는 브라우저가 알려준 값이므로 실제 크기를 다시 확인한다.
      const sizeCheck = checkActualSize(
        isPersonal ? 'personal' : 'shared',
        Number(doc.file_size_bytes),
        buffer.length
      )
      if (!sizeCheck.ok) throw new Error(sizeCheck.message)

      const fileType =
        (doc.file_type as SupportedFileType) || getFileTypeFromExtension(doc.original_name) || 'pdf'
      const { text, pageCount } = await parseDocument(buffer, fileType)
      if (!text.trim()) {
        throw new Error('문서에서 글자를 읽지 못했습니다. 스캔한 이미지 PDF는 지원하지 않습니다.')
      }

      let chunks = chunkText(text)
      if (chunks.length === 0) throw new Error('문서 내용이 너무 짧습니다.')
      if (isPersonal && chunks.length > USER_MAX_CHUNKS) {
        chunks = chunks.slice(0, USER_MAX_CHUNKS)
        truncated = true
      }

      // 이전 시도에서 일부만 들어간 조각이 있으면 지우고 다시 넣는다.
      await db.from('document_chunks').delete().eq('document_id', id)
      for (let i = 0; i < chunks.length; i += INSERT_BATCH) {
        const rows = chunks.slice(i, i + INSERT_BATCH).map((chunk) => ({
          document_id: id,
          user_id: doc.user_id,
          chunk_index: chunk.chunkIndex,
          content: chunk.content,
          embedding: null,
          token_count: chunk.tokenCount,
          page_number: chunk.pageNumber || null,
          metadata: chunk.metadata,
        }))
        const { error } = await db.from('document_chunks').insert(rows)
        if (error) throw new Error(`조각 저장 오류: ${error.message}`)
      }

      // 조각이 모두 들어간 뒤에만 chunk_count 를 기록한다(= 준비 완료 표시).
      total = chunks.length
      const { error } = await db
        .from('documents')
        .update({ chunk_count: total, page_count: pageCount || null })
        .eq('id', id)
      if (error) throw new Error(`문서 정보 저장 오류: ${error.message}`)
    }

    // 임베딩 없는 검색 모드에서는 조각의 글만 있으면 답변에 쓸 수 있으므로 여기서 끝낸다.
    // (벡터 검색으로 되돌린 뒤에는 scripts/reembed-documents.mjs 로 임베딩을 채워야 한다)
    if (retrievalMode() === 'keyword') {
      await db.from('documents').update({ status: 'ready', error_message: null }).eq('id', id)
      return NextResponse.json({ status: 'ready', done: total, total, truncated })
    }

    // ── 2) 임베딩 (시간 예산 안에서 가능한 만큼) ──────────────────────────────
    let remaining = 0
    while (true) {
      const { data: pending, error } = await db
        .from('document_chunks')
        .select('id, content')
        .eq('document_id', id)
        .is('embedding', null)
        .order('chunk_index', { ascending: true })
        .limit(EMBED_BATCH)
      if (error) throw new Error(`조각 조회 오류: ${error.message}`)
      if (!pending || pending.length === 0) break

      const embeddings = await embedTexts(pending.map((p) => p.content as string))
      const results = await Promise.all(
        pending.map((p, i) =>
          db.from('document_chunks').update({ embedding: embeddings[i] }).eq('id', p.id)
        )
      )
      const failed = results.find((r) => r.error)
      if (failed?.error) throw new Error(`임베딩 저장 오류: ${failed.error.message}`)

      if (Date.now() - startedAt > EMBED_BUDGET_MS) {
        const { count } = await db
          .from('document_chunks')
          .select('id', { count: 'exact', head: true })
          .eq('document_id', id)
          .is('embedding', null)
        remaining = count ?? 0
        if (remaining > 0) {
          await db.from('documents').update({ status: 'processing' }).eq('id', id)
          return NextResponse.json({
            status: 'processing',
            done: total - remaining,
            total,
            truncated,
          })
        }
        break
      }
    }

    await db.from('documents').update({ status: 'ready', error_message: null }).eq('id', id)
    return NextResponse.json({ status: 'ready', done: total, total, truncated })
  } catch (err) {
    const message = err instanceof Error ? err.message : '처리 중 오류가 발생했습니다.'
    await db.from('documents').update({ status: 'error', error_message: message }).eq('id', id)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
