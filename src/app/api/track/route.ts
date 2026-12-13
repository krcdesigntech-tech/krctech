import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * 페이지 조회 기록. 브라우저에서 activity_logs 에 직접 넣던 방식은 RLS 에 막혀 한 건도 남지 않아
 * 서버에서 로그인 사용자를 확인한 뒤 관리 클라이언트로 넣는다.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return new NextResponse(null, { status: 204 })

  const body = (await request.json().catch(() => ({}))) as { path?: unknown }
  const path = typeof body.path === 'string' ? body.path.slice(0, 200) : ''
  if (!path.startsWith('/')) return new NextResponse(null, { status: 204 })

  const ua = request.headers.get('user-agent') ?? ''
  const platform = /iPhone|iPad|Android|Mobile/i.test(ua) ? 'mobile' : 'pc'

  await createAdminClient()
    .from('activity_logs')
    .insert({ user_id: user.id, action: 'page_view', metadata: { path, platform } })
  return new NextResponse(null, { status: 204 })
}
