import { NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { requireAdmin } from '@/lib/law/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { syncFacilities, syncGuidelines } from '@/lib/guidelines/sync'

export const runtime = 'nodejs'
export const maxDuration = 300

/**
 * POST /api/guidelines/sync — 실무요령·시설정보를 원본 대시보드에서 다시 받는다.
 * 관리자 '지금 동기화' 단추와 주간 Vercel Cron 이 부른다. 원본 버전이 같으면 건너뛴다.
 *
 * 인증: 관리자 로그인, 또는 cron.
 *   CRON_SECRET 이 설정돼 있으면 cron 은 `Authorization: Bearer <CRON_SECRET>` 로만 통과한다.
 *   설정 전에는 다른 cron 경로와 같이 x-vercel-cron 헤더를 받는다.
 *   (동작은 고정된 원본을 다시 받는 것뿐이라 남용돼도 자료가 바뀌지는 않는다)
 */
async function authorized(request: Request): Promise<boolean> {
  const secret = process.env.CRON_SECRET
  const auth = request.headers.get('authorization')
  if (secret && auth === `Bearer ${secret}`) return true
  if (!secret && request.headers.get('x-vercel-cron')) return true
  return !!(await requireAdmin())
}

export async function POST(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const url = new URL(request.url)
  const force = url.searchParams.get('force') === '1'
  const only = url.searchParams.get('only')
  const db = createAdminClient()
  const log: string[] = []
  const opts = { db, force, log: (l: string) => log.push(l) }

  try {
    const results = []
    if (!only || only === 'guidelines') results.push(await syncGuidelines(opts))
    if (!only || only === 'facilities') results.push(await syncFacilities(opts))
    revalidateTag('guidelines')
    return NextResponse.json({ ok: true, results, log })
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message, log }, { status: 500 })
  }
}

export const GET = POST
