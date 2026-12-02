import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { deleteAccount } from '@/lib/auth/delete-account'

export const maxDuration = 30

/**
 * POST /api/auth/delete-account { confirm: "삭제" } — 로그인한 본인 계정을 지운다.
 * 본인확인 전 계정도 지울 수 있다(미들웨어 허용 경로).
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })

  const body = (await request.json().catch(() => null)) as { confirm?: string } | null
  if (body?.confirm !== '삭제') {
    return NextResponse.json({ error: '확인 문구가 맞지 않습니다.' }, { status: 400 })
  }

  const result = await deleteAccount(user.id)
  if (!result.ok) return NextResponse.json({ error: result.message }, { status: result.status })

  // 이 기기의 로그인 쿠키도 지운다.
  await supabase.auth.signOut().catch(() => undefined)
  return NextResponse.json({ success: true })
}
