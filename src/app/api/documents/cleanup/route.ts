import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getUserRole } from '@/lib/supabase/auth'
import { deleteR2Object } from '@/lib/r2/client'
import { purgeExpiredHistory } from '@/lib/ask/history'

export const maxDuration = 60
export const dynamic = 'force-dynamic'

const BATCH = 50
const STUCK_MS = 24 * 60 * 60 * 1000

/**
 * GET /api/documents/cleanup — 만료된 개인 문서 정리 (하루 1번 Vercel Cron).
 *
 * 대상: (a) expires_at 이 지난 개인 문서, (b) 24시간 넘게 업로드·처리 중에 멈춘 개인 문서.
 * 원본(R2) 삭제에 성공한 문서만 DB 에서 지운다. 실패한 건은 남겨 두고 다음 실행에서 다시 시도한다.
 * 검색 함수와 목록 조회가 expires_at 을 직접 확인하므로, 이 작업이 늦어져도 만료 문서는 쓰이지 않는다.
 *
 * 공용 자료는 건드리지 않는다.
 * 같은 실행에서 보관 기간(30일)이 지난 AI 질문 기록도 지운다(src/lib/ask/history.ts).
 */
export async function GET(request: NextRequest) {
  // Vercel Cron 호출: CRON_SECRET 이 설정돼 있으면 Authorization 헤더로 확인하고,
  // 없으면 기존 refresh-all 과 같이 x-vercel-cron 헤더로 판별한다.
  // (이 작업은 이미 만료된 개인 문서만 지우므로 잘못 호출돼도 피해가 없다.)
  const secret = process.env.CRON_SECRET
  const isCron = secret
    ? request.headers.get('authorization') === `Bearer ${secret}`
    : request.headers.get('x-vercel-cron') !== null
  if (!isCron) {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user || (await getUserRole(user.id)) !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  const db = createAdminClient()
  const now = Date.now()

  const [expired, stuck] = await Promise.all([
    db
      .from('documents')
      .select('id, r2_key')
      .eq('scope', 'personal')
      .lt('expires_at', new Date(now).toISOString())
      .limit(BATCH),
    db
      .from('documents')
      .select('id, r2_key')
      .eq('scope', 'personal')
      .in('status', ['uploading', 'processing'])
      .lt('updated_at', new Date(now - STUCK_MS).toISOString())
      .limit(BATCH),
  ])

  if (expired.error || stuck.error) {
    return NextResponse.json(
      { error: (expired.error ?? stuck.error)!.message },
      { status: 500 }
    )
  }

  const targets = new Map<string, string>()
  for (const row of [...(expired.data ?? []), ...(stuck.data ?? [])]) {
    targets.set(row.id as string, row.r2_key as string)
  }

  let deleted = 0
  let failed = 0
  for (const [id, r2Key] of Array.from(targets).slice(0, BATCH)) {
    try {
      // 없는 키를 지워도 S3/R2 는 성공으로 응답하므로, 업로드가 끝나지 않은 문서도 정리된다.
      await deleteR2Object(r2Key)
    } catch {
      failed++
      continue
    }
    const { error } = await db.from('documents').delete().eq('id', id).eq('scope', 'personal')
    if (error) failed++
    else deleted++
  }

  // AI 질문 기록도 보관 기간(30일)이 지난 것을 함께 지운다. 실패해도 문서 정리 결과는 돌려준다.
  let historyDeleted: number | null = null
  try {
    historyDeleted = await purgeExpiredHistory()
  } catch {
    historyDeleted = null
  }

  return NextResponse.json({ deleted, failed, checked: targets.size, historyDeleted })
}
