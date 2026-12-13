import { createServerClient } from '@supabase/ssr'
import { type CookieOptions } from '@supabase/ssr'
import { NextRequest, NextResponse } from 'next/server'
import { resolveRedirectBase, safeInternalPath } from '@/lib/security'
import { createAdminClient } from '@/lib/supabase/admin'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  const next = safeInternalPath(searchParams.get('next'), '/dashboard')

  // 허용된 호스트만 신뢰해 Host 위조 및 Open Redirect 를 차단한다.
  const redirectBase = resolveRedirectBase(request)

  if (code) {
    // 미들웨어 패턴과 동일하게: response에 직접 쿠키를 설정해야 브라우저에 전달됨
    const response = NextResponse.redirect(`${redirectBase}${next}`)

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll()
          },
          setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
            cookiesToSet.forEach(({ name, value, options }) => {
              request.cookies.set(name, value)
              response.cookies.set(name, value, options)
            })
          },
        },
      }
    )

    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (!error) {
      // 로그인 활동 기록
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        // 본인확인 전 계정은 RLS 에 막히므로 관리 클라이언트로 남긴다(실패해도 로그인은 계속).
        const ua = request.headers.get('user-agent') ?? ''
        await createAdminClient().from('activity_logs').insert({
          user_id: user.id,
          action: 'login',
          metadata: {
            provider: user.app_metadata?.provider ?? 'google',
            email: user.email,
            platform: /iPhone|iPad|Android|Mobile/i.test(ua) ? 'mobile' : 'pc',
          },
        }).then(() => undefined, () => undefined)
      }
      return response
    }
  }

  return NextResponse.redirect(`${redirectBase}/login?error=auth_callback_failed`)
}
