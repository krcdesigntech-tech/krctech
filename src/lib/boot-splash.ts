/**
 * 첫 로딩 화면(부팅 스플래시) 조율 — TerraX 와 같은 방식.
 *
 * 흐름: 앱 시작 화면(네이티브 스플래시 그림) → 같은 디자인의 웹 오버레이(#boot-splash, 진행 막대만 더해짐)
 *       → 첫 화면이 실제로 준비되면 부드럽게 사라짐.
 *  - 오버레이는 루트 레이아웃이 서버에서 바로 그려 보내므로 첫 바이트와 함께 화면에 있다.
 *  - 앱(MainActivity·SceneDelegate)은 window.__krcAppReady 가 켜지면 네이티브 스플래시를 걷는다.
 *    window.__krcBootOverlay 가 함께 켜져 있으면 같은 그림이 이미 덮고 있으므로 바로(짧게) 걷는다.
 *  - "준비됨" = 화면에 라우트 로딩 뼈대([data-route-loading], 각 loading.tsx)가 남아 있지 않고 글꼴이 준비됨.
 *  - 개인정보·약관·로그인 복귀 화면은 스토어·브라우저에서 바로 열리는 문서라 건너뛴다.
 */

export const BOOT_SPLASH_TIMEOUT_MS = 6000
/** 글꼴을 기다리는 최대 시간. 넘으면 대체 글꼴로라도 진행한다. */
export const FONT_WAIT_MS = 1500
export const SKIP_PREFIXES = ['/privacy', '/terms', '/auth']

export function isSplashRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return true
  return !SKIP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

/**
 * 첫 페인트 전에 실행되는 인라인 스크립트: 건너뛸 화면이면 오버레이를 그리지 않게 표시한다.
 * 오래된 웹뷰에서도 돌도록 ES5 로 쓴다.
 */
export function bootSplashScript(): string {
  return (
    `(function(){var r=document.documentElement,p=location.pathname||"/";` +
    `var s=${JSON.stringify(SKIP_PREFIXES)};` +
    `for(var i=0;i<s.length;i++){if(p===s[i]||p.indexOf(s[i]+"/")===0){r.setAttribute("data-boot-splash","off");break;}}})();`
  )
}

/** 라우트 로딩 뼈대가 화면에 남아 있지 않은지. */
export function isPageSettled(doc: Document = document): boolean {
  return !doc.querySelector('[data-route-loading]')
}

/** 글꼴 준비를 기다리되 최대 ms 까지만. */
export function waitForFonts(ms = FONT_WAIT_MS): Promise<void> {
  const fonts = (typeof document !== 'undefined' ? document.fonts : undefined) as FontFaceSet | undefined
  if (!fonts?.ready) return Promise.resolve()
  return Promise.race([fonts.ready.then(() => undefined), new Promise<void>((r) => setTimeout(r, ms))])
}

type NativeFlags = Window & { __krcAppReady?: boolean; __krcBootOverlay?: boolean }

/** 앱에 "웹 화면이 그려졌다"고 알린다. overlay=true 면 같은 디자인의 오버레이가 덮고 있다는 뜻. */
export function signalNativeReady(overlay: boolean): void {
  if (typeof window === 'undefined') return
  const w = window as NativeFlags
  if (overlay) w.__krcBootOverlay = true
  w.__krcAppReady = true
}
