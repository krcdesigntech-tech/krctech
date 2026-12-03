import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isGoogleUser } from '@/lib/auth/google-user'

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname
  const isAuthRoute = pathname.startsWith('/login')
  const isApiRoute = pathname.startsWith('/api')
  const isCallbackRoute = pathname.startsWith('/auth/callback')
  const isPublicRoute = pathname === '/' || pathname === '/terms' || pathname === '/privacy'
  const isAdminRoute = pathname.startsWith('/admin')

  // Redirect unauthenticated users to login
  if (!user && !isAuthRoute && !isApiRoute && !isCallbackRoute && !isPublicRoute) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('redirectTo', pathname)
    return NextResponse.redirect(loginUrl)
  }

  // Redirect authenticated users away from login page
  if (user && isAuthRoute) {
    // (본인확인 전이면 다음 요청에서 /verify 로 다시 보내진다)
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  // ── 본인확인 관문 ───────────────────────────────────────────────────────
  // 로그인한 계정은 직원 메일(@ekr.or.kr) 인증을 마쳐야 화면과 API 를 쓸 수 있다.
  // 구글이 아닌 방법으로 만든 계정은 본인확인을 통과할 수 없으므로 여기서 계속 막힌다.
  if (user && !isPublicRoute && !isCallbackRoute) {
    const isVerifyPage = pathname === '/verify'
    // 본인확인 전에도 쓸 수 있는 API: 본인확인, 그리고 계정 삭제(스토어 요건 — 가입만 한 계정도 지울 수 있어야 한다)
    const isVerifyApi =
      pathname.startsWith('/api/auth/verify-employee') || pathname === '/api/auth/delete-account'

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role, access_status')
      .eq('id', user.id)
      .maybeSingle()

    // 상태를 읽지 못하면 통과시키지 않는다(닫힌 쪽으로 실패). 되돌려 보내면 무한 이동이 될 수 있어
    // 그 자리에서 알린다.
    if (profileError) {
      return isApiRoute
        ? NextResponse.json({ error: '계정 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.' }, { status: 503 })
        : new NextResponse('계정 상태를 확인하지 못했습니다. 잠시 후 새로고침해 주세요.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
    }

    const isAdmin = profile?.role === 'admin'
    const verified = isAdmin || (profile?.access_status === 'verified' && isGoogleUser(user))

    if (!verified && !isVerifyPage && !isVerifyApi) {
      if (isApiRoute) {
        return NextResponse.json(
          { error: '본인확인이 필요합니다.', code: 'VERIFY_REQUIRED' },
          { status: 403 }
        )
      }
      return NextResponse.redirect(new URL('/verify', request.url))
    }
    if (verified && isVerifyPage) {
      return NextResponse.redirect(new URL('/dashboard', request.url))
    }

    // 관리자 화면은 관리자만.
    if (isAdminRoute && !isAdmin) {
      return NextResponse.redirect(new URL('/dashboard', request.url))
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    // /api/* 경로는 확장자(.png 등)가 붙어도 반드시 미들웨어(본인확인 관문)를 거친다.
    '/api/:path*',
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2)$).*)',
  ],
}
