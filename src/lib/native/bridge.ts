/**
 * iOS·Android 앱(Capacitor) 안에서만 쓰는 연결 코드 (브라우저 전용).
 *
 * 앱은 이 사이트를 그대로 띄운다(mobile/capacitor.config.ts 의 server.url).
 * Capacitor 가 웹뷰에 window.Capacitor 를 넣어 주므로, 사이트는 그 객체로 플러그인을 부른다
 * (웹 묶음에 @capacitor 패키지를 넣지 않는다 — 웹 브라우저에서는 아무 일도 하지 않는다).
 *
 * 앱 식별자는 mobile/app.config.json 의 appId 와 같아야 한다.
 */

export const APP_SCHEME = 'kr.or.ekr.krctech'
export const AUTH_CALLBACK = `${APP_SCHEME}://auth-callback`

type Listener = { remove: () => Promise<void> }

interface CapacitorPlugins {
  App?: {
    /** 앱에 주입된 구현은 Promise 가 아니라 Listener 를 바로 돌려준다 — `.then` 을 직접 붙이지 말 것. */
    addListener: (
      event: string,
      cb: (ev: { url?: string; canGoBack?: boolean; isActive?: boolean }) => void
    ) => Promise<Listener> | Listener
    exitApp: () => Promise<void>
  }
  Browser?: {
    open: (opts: { url: string; presentationStyle?: 'popover' | 'fullscreen' }) => Promise<void>
    close: () => Promise<void>
  }
  Filesystem?: {
    writeFile: (opts: { path: string; data: string; directory: string; recursive?: boolean }) => Promise<{ uri: string }>
  }
  Share?: {
    share: (opts: { title?: string; files?: string[]; dialogTitle?: string }) => Promise<unknown>
  }
  /** @aparajita/capacitor-biometric-auth */
  BiometricAuthNative?: {
    checkBiometry: () => Promise<{ isAvailable: boolean; deviceIsSecure?: boolean }>
    internalAuthenticate: (opts: {
      reason: string
      cancelTitle?: string
      allowDeviceCredential?: boolean
      iosFallbackTitle?: string
      androidTitle?: string
      androidSubtitle?: string
      androidConfirmationRequired?: boolean
    }) => Promise<void>
  }
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean
  getPlatform?: () => string
  Plugins?: CapacitorPlugins
}

function cap(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor ?? null
}

/** 앱(웹뷰) 안에서 돌고 있는가. */
export function isNativeApp(): boolean {
  const c = cap()
  return !!c && typeof c.isNativePlatform === 'function' && c.isNativePlatform()
}

export function nativePlatform(): 'ios' | 'android' | 'web' {
  const p = isNativeApp() ? cap()?.getPlatform?.() : 'web'
  return p === 'ios' || p === 'android' ? p : 'web'
}

export function nativePlugins(): CapacitorPlugins {
  return (isNativeApp() && cap()?.Plugins) || {}
}

interface OAuthClient {
  auth: {
    signInWithOAuth: (args: {
      provider: 'google'
      options: { redirectTo: string; skipBrowserRedirect: boolean; queryParams?: Record<string, string> }
    }) => Promise<{ data: { url: string | null }; error: { message: string } | null }>
    exchangeCodeForSession: (code: string) => Promise<{ data: { session: unknown | null }; error: { message: string } | null }>
  }
}

let authListener: Listener | null = null

/**
 * 앱에서의 구글 로그인.
 *
 * 구글은 앱 내장 화면(웹뷰)에서의 로그인을 막는다. 그래서 시스템 브라우저(사파리 뷰·크롬 탭)로 열고,
 * 로그인 뒤 `kr.or.ekr.krctech://auth-callback?code=…` 으로 앱에 돌아오면 그 코드를 세션으로 바꾼다(PKCE).
 * 코드 검증값은 로그인을 시작한 이 웹뷰에 저장돼 있으므로, 교환도 이 웹뷰에서 해야 한다.
 */
export async function signInWithGoogleNative(
  supabase: OAuthClient,
  handlers: { onSuccess: () => void; onError: (message: string) => void }
): Promise<void> {
  const { App, Browser } = nativePlugins()
  if (!App || !Browser) throw new Error('앱 구성 요소를 불러오지 못했습니다. 앱을 다시 실행해 주세요.')

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: AUTH_CALLBACK,
      skipBrowserRedirect: true,
      queryParams: { prompt: 'select_account' },
    },
  })
  if (error || !data.url) throw new Error(error?.message || '로그인 주소를 만들지 못했습니다.')

  if (authListener) {
    try {
      await authListener.remove()
    } catch {
      /* 무시 */
    }
  }
  authListener = await App.addListener('appUrlOpen', async (ev) => {
    if (!ev?.url || !ev.url.startsWith(AUTH_CALLBACK)) return
    try {
      await Browser.close()
    } catch {
      /* iOS 는 이미 닫혀 있다 */
    }
    const u = new URL(ev.url.replace(`${APP_SCHEME}://`, 'https://app/'))
    const qs = new URLSearchParams(u.search + (u.hash ? `&${u.hash.slice(1)}` : ''))
    const failure = qs.get('error_description') || qs.get('error')
    if (failure) return handlers.onError(`로그인하지 못했습니다: ${failure}`)
    const code = qs.get('code')
    if (!code) return handlers.onError('로그인 정보를 받지 못했습니다. 다시 시도해 주세요.')

    const result = await supabase.auth.exchangeCodeForSession(code)
    if (result.error || !result.data.session) {
      return handlers.onError('로그인을 마치지 못했습니다. 다시 시도해 주세요.')
    }
    handlers.onSuccess()
  })

  await Browser.open({ url: data.url, presentationStyle: 'popover' })
}

/** 바깥 주소를 시스템 브라우저로 연다. 앱이 아니면 false. */
export async function openExternal(url: string): Promise<boolean> {
  const { Browser } = nativePlugins()
  if (!Browser) return false
  await Browser.open({ url })
  return true
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] || '')
    r.onerror = reject
    r.readAsDataURL(blob)
  })
}

function filenameFrom(res: Response, url: string): string {
  const cd = res.headers.get('Content-Disposition') || ''
  const star = cd.match(/filename\*=(?:UTF-8'')?([^;]+)/i)
  if (star) {
    try {
      return decodeURIComponent(star[1].replace(/"/g, ''))
    } catch {
      /* 아래로 */
    }
  }
  const plain = cd.match(/filename="?([^";]+)"?/i)
  if (plain) return plain[1]
  try {
    return decodeURIComponent(new URL(url, location.href).pathname.split('/').pop() || '') || '파일'
  } catch {
    return '파일'
  }
}

/**
 * 사이트 안의 파일 주소를 받아 공유창으로 넘긴다(파일 앱 저장·메신저·메일).
 * 웹뷰는 내려받기를 스스로 처리하지 못한다.
 */
export async function shareDownload(url: string, suggestedName?: string): Promise<void> {
  const { Filesystem, Share } = nativePlugins()
  if (!Filesystem || !Share) throw new Error('앱 구성 요소를 불러오지 못했습니다.')
  const res = await fetch(url, { credentials: 'same-origin' })
  if (!res.ok) throw new Error(`파일을 받지 못했습니다. (${res.status})`)
  const blob = await res.blob()
  const name = (suggestedName || filenameFrom(res, url)).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120) || '파일'
  const written = await Filesystem.writeFile({
    path: `shared/${Date.now()}_${name}`,
    data: await blobToBase64(blob),
    directory: 'CACHE',
    recursive: true,
  })
  try {
    await Share.share({ title: name, files: [written.uri], dialogTitle: '파일 저장·공유' })
  } catch (e) {
    // 사용자가 공유창을 닫은 경우는 오류가 아니다.
    if (!/cancel/i.test(String((e as Error)?.message ?? e))) throw e
  }
}
