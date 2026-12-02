'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { AlertTriangle, ExternalLink, Copy, Check } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import {
  detectInAppBrowser,
  buildExternalOpenUrl,
  IN_APP_BROWSER_LABEL,
  type InAppBrowser,
} from '@/lib/in-app-browser'
import { isNativeApp, signInWithGoogleNative } from '@/lib/native/bridge'
import { markUnlocked } from '@/lib/native/app-lock'

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" xmlns="http://www.w3.org/2000/svg">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  )
}

export default function LoginPage() {
  const searchParams = useSearchParams()
  const rawRedirect = searchParams.get('redirectTo') || '/dashboard'
  const redirectTo = /^\/(?!\/)[^\s\\]*$/.test(rawRedirect) ? rawRedirect : '/dashboard'
  const hasError = searchParams.get('error') === 'auth_callback_failed'

  const [loading, setLoading] = useState(false)
  const [inApp, setInApp] = useState<InAppBrowser>(null)
  const [copied, setCopied] = useState(false)
  const [nativeError, setNativeError] = useState<string | null>(null)

  const supabase = createClient()

  useEffect(() => {
    // 우리 앱(Capacitor) 안이면 인앱 브라우저 경고를 띄우지 않는다 — 앱 전용 로그인 경로를 쓴다.
    setInApp(isNativeApp() ? null : detectInAppBrowser(navigator.userAgent))
  }, [])

  async function handleGoogleLogin() {
    setLoading(true)
    setNativeError(null)
    if (isNativeApp()) {
      // 앱: 시스템 브라우저로 로그인하고 앱으로 돌아와 세션을 받는다(src/lib/native/bridge.ts).
      try {
        await signInWithGoogleNative(supabase, {
          onSuccess: () => {
            markUnlocked() // 방금 로그인했으니 앱 잠금 확인은 건너뛴다
            window.location.assign(redirectTo.startsWith('/') ? redirectTo : '/dashboard')
          },
          onError: (message) => {
            setNativeError(message)
            setLoading(false)
          },
        })
        // 브라우저가 열렸다. 사용자가 로그인하지 않고 닫으면 다시 누를 수 있게 한다.
        setLoading(false)
      } catch (e) {
        setNativeError((e as Error).message)
        setLoading(false)
      }
      return
    }
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(redirectTo)}`,
      },
    })
    // Page redirects to Google — loading state stays true
  }

  function handleOpenExternal() {
    const target = buildExternalOpenUrl(inApp, window.location.href)
    if (target) {
      window.location.href = target
    } else {
      handleCopyLink()
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // 클립보드 권한이 없으면 사용자가 주소창에서 직접 복사하도록 둔다
    }
  }

  return (
    <Card className="text-center">
      <h2 className="text-xl font-bold text-gray-900 mb-2">로그인</h2>
      <p className="text-sm text-gray-500 mb-8">
        기술박사의 농공노트에 오신 것을 환영합니다.
        <br />Google 계정으로 로그인하세요.
      </p>

      {nativeError && (
        <p role="alert" className="text-sm text-status-error-ink bg-status-error-light px-3 py-2 rounded-btn mb-4">
          {nativeError}
        </p>
      )}

      {hasError && (
        <p className="text-sm text-status-error bg-status-error-light px-3 py-2 rounded-btn mb-4">
          로그인 중 오류가 발생했습니다. 다시 시도해 주세요.
        </p>
      )}

      {inApp && (
        <div className="text-left bg-status-warning-light border border-status-warning/30 rounded-btn p-4 mb-4">
          <div className="flex items-start gap-2 mb-2">
            <AlertTriangle size={18} className="text-status-warning shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-gray-900">
                {IN_APP_BROWSER_LABEL[inApp]} 브라우저에서는 구글 로그인이 안 됩니다
              </p>
              <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                Google 보안 정책으로 인앱 브라우저에서는 로그인이 차단됩니다. 아래 버튼으로
                Chrome·Safari 등 기본 브라우저에서 열어 로그인해 주세요.
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="md"
            onClick={handleOpenExternal}
            icon={<ExternalLink size={16} />}
            className="w-full justify-center mt-2"
          >
            기본 브라우저로 열기
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={handleCopyLink}
            icon={copied ? <Check size={16} /> : <Copy size={16} />}
            className="w-full justify-center mt-1.5"
          >
            {copied ? '주소가 복사되었습니다' : '주소 복사'}
          </Button>
        </div>
      )}

      <Button
        type="button"
        variant="secondary"
        size="lg"
        onClick={handleGoogleLogin}
        loading={loading}
        className="w-full gap-3 justify-center"
      >
        {!loading && <GoogleIcon />}
        Google로 로그인
      </Button>

      <p className="text-center text-xs text-gray-400 mt-6">
        로그인 시{' '}
        <Link href="/terms" className="text-primary hover:underline">
          서비스 이용약관
        </Link>{' '}
        및{' '}
        <Link href="/privacy" className="text-primary hover:underline">
          개인정보 처리방침
        </Link>
        에 동의하는 것으로 간주합니다.
      </p>
    </Card>
  )
}
