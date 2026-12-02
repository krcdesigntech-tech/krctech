/**
 * 로그인 제공자 확인. 미들웨어(Edge 런타임)에서도 쓰므로 Node 전용 모듈을 들여오지 않는다.
 */
export const ALLOWED_LOGIN_PROVIDERS = ['google']

/**
 * 구글로 확인된 계정인가. Supabase 의 이메일·비밀번호 가입이 켜져 있어도
 * 그렇게 만든 계정은 받지 않는다.
 */
export function isGoogleUser(
  user: { app_metadata?: { provider?: string; providers?: string[] } } | null | undefined
): boolean {
  const meta = user?.app_metadata
  if (!meta) return false
  const providers = [meta.provider, ...(meta.providers ?? [])]
  return providers.some((p) => !!p && ALLOWED_LOGIN_PROVIDERS.includes(p))
}
