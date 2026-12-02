import { timingSafeEqual } from 'node:crypto'

/**
 * 내부 이동 경로 검증 (Open Redirect 방지).
 * 단일 '/' 로 시작하고 '//', '\', 제어문자, 공백이 없는 상대 경로만 허용한다.
 */
export function safeInternalPath(raw: string | null | undefined, fallback = '/dashboard'): string {
  if (!raw) return fallback
  const trimmed = raw.trim()
  if (!/^\/(?!\/)[^\s\\]*$/.test(trimmed)) return fallback
  // URL 파싱 후에도 같은 출처로 해석되는지 한 번 더 확인한다.
  try {
    const parsed = new URL(trimmed, 'https://safe.local')
    if (parsed.origin !== 'https://safe.local') return fallback
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return fallback
  }
}

/**
 * OAuth 콜백 등 리다이렉트 기준 출처 결정 (Host 헤더 위조 방지).
 * NEXT_PUBLIC_APP_URL 호스트 또는 요청 origin 호스트와 일치할 때만 x-forwarded-host 를 신뢰한다.
 */
export function resolveRedirectBase(request: Request): string {
  const { origin, host: reqHost } = new URL(request.url)
  const allowedHosts = new Set<string>([reqHost.toLowerCase()])
  const appUrl = process.env.NEXT_PUBLIC_APP_URL
  if (appUrl) {
    try {
      allowedHosts.add(new URL(appUrl).host.toLowerCase())
    } catch {
      /* 무시 */
    }
  }
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase()
  if (forwardedHost && allowedHosts.has(forwardedHost)) {
    return `https://${forwardedHost}`
  }
  return origin
}

/**
 * Vercel Cron 호출 인증.
 * CRON_SECRET 이 설정되어 있고 Authorization: Bearer <CRON_SECRET> 가 정확히 일치할 때만 통과한다.
 * 위조 가능한 x-vercel-cron 헤더만으로는 통과시키지 않는다.
 */
export function isValidCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret || secret.length < 16) return false
  const auth = request.headers.get('authorization') ?? ''
  const expected = `Bearer ${secret}`
  const a = Buffer.from(auth)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

/**
 * 클라이언트 IP 추출.
 * Vercel 플랫폼이 덮어쓰는 x-vercel-forwarded-for / x-real-ip 를 우선 사용한다.
 */
export function getClientIp(request: Request): string | null {
  const vercelIp = request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
  if (vercelIp) return vercelIp
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  const xff = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return xff || null
}
