import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isGoogleUser } from './employee-verify'
import { loadVerifyProfile, type VerifyResult } from './verify-service'
import type { SupabaseClient } from '@supabase/supabase-js'

/** 본인확인 API 공통 처리: 로그인·구글 계정 확인 → 프로필 → handler. */
export async function handleVerifyRequest(
  request: NextRequest,
  handler: (
    db: SupabaseClient,
    profile: NonNullable<Awaited<ReturnType<typeof loadVerifyProfile>>>,
    body: Record<string, unknown>,
    ip: string | null
  ) => Promise<VerifyResult>
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ success: false, code: 'UNAUTHENTICATED', message: '로그인이 필요합니다.' }, { status: 401 })
  }
  if (!isGoogleUser(user)) {
    return NextResponse.json(
      { success: false, code: 'PROVIDER_NOT_ALLOWED', message: '구글 계정으로 로그인해 주세요.' },
      { status: 403 }
    )
  }

  const db = createAdminClient()
  const profile = await loadVerifyProfile(db, user.id)
  if (!profile) {
    return NextResponse.json(
      { success: false, code: 'ROSTER_UNAVAILABLE', message: '계정 정보를 찾지 못했습니다. 다시 로그인해 주세요.' },
      { status: 503 }
    )
  }

  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  // Vercel 이 붙이는 실제 접속 주소. 여러 개면 맨 앞이 클라이언트.
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null

  const result = await handler(db, profile, body, ip)
  return NextResponse.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } })
}
