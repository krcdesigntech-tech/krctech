import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { embedQuery } from '@/lib/llm/hf-embeddings'
import { generateStream, type LlmMessage } from '@/lib/llm/openrouter'
import { parseLegalQuery } from '@/lib/law/query-parser'
import { resolveCanonicalName } from '@/lib/law/name-canonicalizer'
import { createAdminClient } from '@/lib/supabase/admin'
import { fallbackPlan, retrievalMode } from '@/lib/retrieval/keyword-core'
import { planSearch, searchLawChunks, searchDocumentChunks } from '@/lib/retrieval/keyword-search'
import {
  searchFacilities,
  searchGuidelines,
  type FacilityMatch,
  type GuidelineMatch,
} from '@/lib/guidelines/retrieval'
import { searchExamNotes, type ExamNoteMatch } from '@/lib/notes/retrieval'
import { getUserRole } from '@/lib/supabase/auth'
import { DAILY_ASK_LIMIT, consumeAsk, refundAsk } from '@/lib/ask/quota'

export const maxDuration = 60

const PROMPT_VERSION = 'ask-v3-law+docs+guide+notes'
/** 실무요령 절·시설 근거 수 */
const GUIDE_MAX_SOURCES = 3
const NOTE_MAX_SOURCES = 3
const FACILITY_MAX_SOURCES = 3

/** 법령명·조문을 지정하지 않은 질문에서 법령 근거로 인정하는 최소 유사도. */
const LAW_MIN_SIMILARITY = 0.3
const LAW_MAX_SOURCES = 8
/** 문서(공용 자료 + 내 문서) 근거 수와 최소 유사도. */
const DOC_MATCH_COUNT = 4
const DOC_MIN_SIMILARITY = 0.3
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

interface LawMatch {
  chunk_id: string
  law_id: string
  law_name: string
  canonical_law_name: string | null
  article_no: string | null
  article_title: string | null
  content: string
  kind: string
  source: string
  similarity: number
  score: number
  source_anchor: Record<string, unknown> | null
}

interface DocMatch {
  id: string
  document_id: string
  chunk_index: number
  content: string
  page_number: number | null
  similarity: number
  document_name: string
  scope: 'shared' | 'personal'
  expires_at: string | null
}

const SYSTEM_PROMPT = `당신은 대한민국 토목 조사설계 실무를 돕는 AI입니다.
아래에 주어진 '법령 근거'(법제처 조문), '실무요령 근거'(한국농어촌공사 조사설계실무요령), '시설 근거'(공공데이터포털 농업기반시설 시설제원), '기술사노트 근거'(기술사 강의노트 — 이론·기출 정리), '자료 근거'(기관 공용 자료, 사용자가 올린 문서)만 사용해 정확하게 답변합니다.

[규칙]
1. 반드시 제공된 근거에 기반해 답변하세요.
2. 근거에 없는 내용은 "제공된 근거에서 해당 정보를 찾을 수 없습니다"라고 밝히고 추정하지 마세요.
3. 법령을 인용할 때는 법령명과 조문 번호를 함께 적으세요. (예: 「환경영향평가법」 제9조)
4. 자료를 인용할 때는 문서명을 함께 적으세요. (예: 〈설계기준 2026.pdf〉)
5. 법령과 자료의 내용이 서로 다르면 법령을 우선하고, 다르다는 사실을 알려 주세요.
5-1. 실무요령을 인용할 때는 편과 절 번호를 함께 적으세요. (예: 〈실무요령 제1편 4.2.1 여유고〉) 실무요령은 설계 기준이며 법령이 아닙니다.
5-2. 시설 제원은 '시설 근거'의 숫자와 단위를 그대로 쓰고, '원자료 확인 필요'로 표시된 값은 그 사실을 함께 알려 주세요.
5-3. 기술사노트를 인용할 때는 책과 항목 제목을 함께 적으세요. (예: 〈기술사노트 농어업토목 · 토양수분의 형태 및 특징〉) 기술사노트는 학습용 정리이며, 법령·실무요령과 내용이 다르면 법령·실무요령을 우선하고 다르다는 사실을 알려 주세요.
6. 수치·기준·대상은 근거 그대로 정확하게 인용하세요.
7. 한국어로, 실무자가 이해하기 쉽게 답변하세요. 핵심 결론을 먼저 쓰고 근거를 이어서 정리하세요.
7-1. 굵게(**)는 핵심 결론·기준 수치처럼 꼭 눈에 띄어야 할 짧은 말에만 쓰고, 문장이나 문단 전체를 굵게 쓰지 마세요. 소제목은 ### 를 쓰세요.
8. 본 답변은 법률 자문이 아니라 업무 참고용임을 끝에 한 줄로 덧붙이세요.`

const SCOPE_LABEL = { shared: '공용 자료', personal: '내 문서' } as const

function buildMessages(
  question: string,
  laws: LawMatch[],
  docs: DocMatch[],
  guides: GuidelineMatch[],
  facilities: FacilityMatch[],
  notes: ExamNoteMatch[]
): LlmMessage[] {
  const lawContext = laws.length
    ? laws
        .map((m, i) => {
          const label = `${m.law_name} ${m.article_no ?? ''}`.trim()
          return `[법령 근거 ${i + 1}: ${label}]\n${m.content}`
        })
        .join('\n\n---\n\n')
    : '해당하는 법령 근거를 찾지 못했습니다.'

  const docContext = docs.length
    ? docs
        .map((d, i) => `[자료 근거 ${i + 1}: ${d.document_name} · ${SCOPE_LABEL[d.scope]}]\n${d.content}`)
        .join('\n\n---\n\n')
    : '해당하는 자료 근거를 찾지 못했습니다.'

  const guideContext = guides.length
    ? guides
        .map(
          (g, i) =>
            `[실무요령 근거 ${i + 1}: 제${g.volume_id}편 ${g.volume_name} ${g.num} ${g.title}${g.print_page ? ` (p.${g.print_page})` : ''}]\n${g.excerpt}`
        )
        .join('\n\n---\n\n')
    : '해당하는 실무요령 근거를 찾지 못했습니다.'

  const noteSection = notes.length
    ? `## 기술사노트 근거\n\n${notes.map((n, i) => `[기술사노트 근거 ${i + 1}: ${n.book_title} · ${n.title}]\n${n.excerpt}`).join('\n\n---\n\n')}\n\n`
    : ''
  const facilitySection = facilities.length
    ? `## 시설 근거\n\n${facilities.map((f, i) => `[시설 근거 ${i + 1}: ${f.name} ${f.type_key} · ${f.region}]\n${f.content}`).join('\n\n---\n\n')}\n\n`
    : ''

  return [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `## 법령 근거\n\n${lawContext}\n\n## 실무요령 근거\n\n${guideContext}\n\n${facilitySection}${noteSection}## 자료 근거\n\n${docContext}\n\n## 질문\n\n${question}`,
    },
  ]
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })

  const { question } = await request.json()
  if (!question?.trim()) {
    return NextResponse.json({ error: '질문을 입력해 주세요.' }, { status: 400 })
  }
  const q = question.trim().slice(0, 2000)

  // 하루 한도(계정당 10회, 한국 시간 0시 기준). 관리자는 제한하지 않는다.
  // 한도 기능을 쓸 수 없는 상태(DB 미업데이트 등)면 질문은 막지 않는다.
  let remaining: number | null = null
  let counted = false
  if ((await getUserRole(user.id)) !== 'admin') {
    const quota = await consumeAsk(user.id)
    if (!quota.ok && quota.reason === 'limit') {
      return NextResponse.json(
        {
          error: `오늘 질문 ${DAILY_ASK_LIMIT}회를 모두 썼습니다. 내일 0시(한국 시간)부터 다시 질문할 수 있습니다.`,
          code: 'ASK_LIMIT',
          remaining: 0,
        },
        { status: 429 }
      )
    }
    if (quota.ok) {
      remaining = quota.remaining
      counted = true
    }
  }
  /** 답변을 만들지 못하고 끝날 때 쓴 횟수를 돌려준다(한 번만). */
  const refund = async () => {
    if (!counted) return
    counted = false
    await refundAsk(user.id)
    if (remaining != null) remaining += 1
  }

  const parsed = parseLegalQuery(q)
  const service = await createServiceClient()
  const mode = retrievalMode()
  let matches: LawMatch[] = []
  let docMatches: DocMatch[] = []
  // 실무요령·시설은 임베딩 없이 낱말로 찾는다(두 검색 방식 공통). 실패하면 빈 목록.
  let guideKeywords = fallbackPlan(q).keywords

  if (mode === 'keyword') {
    // ── 임베딩 없는 검색 ────────────────────────────────────────────────────
    // 답변 모델이 질문에서 법령명·조문·핵심어를 뽑고, 그 낱말로 조문과 문서를 찾는다.
    // (임베딩 서비스를 쓸 수 없을 때의 경로. RETRIEVAL_MODE / LLM_PROVIDER 로 전환)
    const admin = createAdminClient()
    const { plan } = await planSearch(q)
    guideKeywords = plan.keywords.length ? plan.keywords : guideKeywords
    try {
      matches = await searchLawChunks(admin, plan, LAW_MAX_SOURCES)
    } catch (e) {
      await refund()
      return NextResponse.json(
        { error: `법령 검색 오류: ${(e as Error).message}` },
        { status: 500 }
      )
    }
    // viewer 는 항상 검증된 로그인 사용자 id. 실패하면 빈 목록(법령만으로 답변).
    docMatches = await searchDocumentChunks(admin, plan, user.id, DOC_MATCH_COUNT)
  } else {
    // 1) 질문 임베딩 + 법령명/조문 파싱
    let queryEmbedding: number[] = []
    try {
      queryEmbedding = await embedQuery(q)
    } catch (e) {
      await refund()
      return NextResponse.json(
        { error: `임베딩 오류: ${(e as Error).message}` },
        { status: 502 }
      )
    }

    // 2) 하이브리드 법령 조문 검색 (법령명은 학습된 별칭(law_aliases)으로 정식명 확장)
    const lawNameFilter = parsed.lawName
      ? await resolveCanonicalName(service, parsed.lawName)
      : null
    const { data, error } = await createAdminClient().rpc('match_law_chunks', {
      query_embedding: queryEmbedding,
      match_count: 12,
      query_text: q,
      law_name_filter: lawNameFilter,
      article_filter: parsed.articleRef,
    })
    if (error) {
      await refund()
      return NextResponse.json({ error: `법령 검색 오류: ${error.message}` }, { status: 500 })
    }

    // 법령명·조문을 직접 지정한 질문은 검색 결과를 그대로 쓰고, 그렇지 않으면 유사도 하한을 넘는 것만
    // 근거로 쓴다(문서에 대한 질문에 무관한 법령이 근거로 붙는 것을 막는다).
    const explicitLaw = !!lawNameFilter || !!parsed.articleRef
    matches = ((data || []) as LawMatch[])
      .filter((m) => explicitLaw || m.similarity >= LAW_MIN_SIMILARITY)
      .slice(0, LAW_MAX_SOURCES)

    // 2-b) 문서 검색: 공용 자료 전체 + 로그인한 본인의 만료 전 개인 문서.
    //      함수는 service_role 전용이고 viewer_id 는 항상 검증된 로그인 사용자 id 다.
    //      실패(예: DB 미업데이트)해도 법령만으로 답변을 계속한다.
    try {
      const { data: docData, error: docError } = await createAdminClient().rpc(
        'match_document_chunks_scoped',
        {
          query_embedding: queryEmbedding,
          match_threshold: DOC_MIN_SIMILARITY,
          match_count: DOC_MATCH_COUNT,
          viewer_id: user.id,
        }
      )
      if (!docError) docMatches = (docData || []) as DocMatch[]
    } catch {
      /* 문서 검색 실패는 무시 */
    }
  }

  const guideDb = createAdminClient()
  const [guideMatches, facilityMatches, noteMatches] = await Promise.all([
    searchGuidelines(guideDb, guideKeywords, GUIDE_MAX_SOURCES),
    searchFacilities(guideDb, q, FACILITY_MAX_SOURCES),
    searchExamNotes(guideDb, guideKeywords, NOTE_MAX_SOURCES),
  ])

  const lawSources = matches.map((m) => ({
    kind: 'law' as const,
    law_name: m.law_name,
    article_no: m.article_no,
    similarity: m.similarity,
    score: m.score,
    source: m.source,
    snippet: m.content.slice(0, 160),
  }))
  const docSources = docMatches.map((d) => ({
    kind: d.scope,
    document_id: d.document_id,
    document_name: d.document_name,
    similarity: d.similarity,
    expires_at: d.expires_at,
    snippet: d.content.slice(0, 160),
  }))
  const guideSources = guideMatches.map((g) => ({
    kind: 'guideline' as const,
    section_id: g.section_id,
    volume_id: g.volume_id,
    volume_name: g.volume_name,
    num: g.num,
    title: g.title,
    print_page: g.print_page,
    snippet: g.excerpt.slice(0, 160),
  }))
  const facilitySources = facilityMatches.map((f) => ({
    kind: 'facility' as const,
    code: f.code,
    name: f.name,
    type_key: f.type_key,
    region: f.region,
    snippet: f.content.split('\n').slice(2, 5).join(' · ').slice(0, 160),
  }))
  const noteSources = noteMatches.map((n) => ({
    kind: 'note' as const,
    book_id: n.book_id,
    book_title: n.book_title,
    anchor: n.anchor,
    title: n.title,
    snippet: n.excerpt.slice(0, 160),
  }))
  const sources = [...lawSources, ...guideSources, ...facilitySources, ...noteSources, ...docSources]
  // 로그에는 개인 문서의 본문을 남기지 않는다(문서가 만료된 뒤에도 내용이 남지 않도록).
  const loggedSources = [
    ...lawSources,
    ...guideSources,
    ...facilitySources,
    ...noteSources,
    ...docSources.map((d) => (d.kind === 'personal' ? { ...d, snippet: undefined } : d)),
  ]

  // 3) 스트리밍 답변 + 로깅
  const encoder = new TextEncoder()
  const messages = buildMessages(q, matches, docMatches, guideMatches, facilityMatches, noteMatches)
  const startedAt = Date.now()

  // qa_logs 기록 (자가학습 신호). 실패해도 응답에는 영향 없음.
  async function logQa(answer: string, status: 'success' | 'error' | 'empty', errorCode?: string) {
    try {
      // 관리 클라이언트로 기록한다. 쿠키가 실린 클라이언트는 로그인 사용자 권한이라
      // qa_logs 에 쓸 수 없어, 지금까지 기록이 한 건도 남지 않았다.
      const { data: row } = await createAdminClient()
        .from('qa_logs')
        .insert({
          user_id: user!.id,
          question: q,
          question_hash: sha(q.replace(/\s+/g, '')),
          parsed,
          sources: loggedSources,
          source_snapshot: matches.slice(0, 3).map((m) => ({
            law_name: m.law_name,
            article_no: m.article_no,
            content: m.content.slice(0, 400),
          })),
          top_score: matches[0]?.score ?? null,
          answer: answer || null,
          status,
          error_code: errorCode ?? null,
          embedding_provider: mode === 'keyword' ? 'none' : 'huggingface',
          embedding_model: mode === 'keyword' ? 'keyword-search' : 'BAAI/bge-m3',
          generation_provider: 'groq+openrouter',
          model_used: 'auto-chain',
          prompt_version: PROMPT_VERSION,
          prompt_hash: sha(SYSTEM_PROMPT),
          retrieval_count: matches.length + docMatches.length + guideMatches.length + facilityMatches.length + noteMatches.length,
          latency_ms: Date.now() - startedAt,
        })
        .select('id')
        .single()
      return row?.id ?? null
    } catch {
      return null
    }
  }

  const readable = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`))
      try {
        send({ type: 'sources', sources })

        if (matches.length === 0 && docMatches.length === 0 && guideMatches.length === 0 && facilityMatches.length === 0 && noteMatches.length === 0) {
          const msg =
            '질문과 관련된 근거를 법령·실무요령·자료에서 찾지 못했습니다. 법령명이나 조문 번호, 설계 기준 용어, 문서에 나오는 용어를 넣어 다시 질문해 보세요.'
          send({ type: 'chunk', content: msg })
          const qaLogId = await logQa(msg, 'empty')
          send({ type: 'done', qaLogId, remaining })
          return
        }

        let fullAnswer = ''
        for await (const token of generateStream(messages)) {
          fullAnswer += token
          send({ type: 'chunk', content: token })
        }
        const qaLogId = await logQa(fullAnswer, 'success')
        send({ type: 'done', qaLogId, remaining })
      } catch (err) {
        const message = err instanceof Error ? err.message : '답변 생성 중 오류가 발생했습니다.'
        await logQa('', 'error', message.slice(0, 200))
        await refund() // 답변을 만들지 못했으므로 횟수에서 뺀다
        send({ type: 'error', message, remaining })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(readable, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
}
