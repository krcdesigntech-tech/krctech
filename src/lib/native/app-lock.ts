/**
 * 앱 잠금 (생체인증) — 앱(iOS·Android) 안에서만 동작한다.
 *
 *   - 앱을 처음 열 때, 그리고 5분 넘게 나갔다 돌아올 때 Face ID·지문으로 확인한다
 *     (실패하면 기기 암호로도 풀 수 있다).
 *   - 앱 전환 화면(최근 앱 목록)에는 내용 대신 가림막이 보인다.
 *   - 더보기의 '앱 잠금'에서 끌 수 있다. 기본은 켜짐.
 *   - 생체인증도 기기 암호도 없는 기기는 잠글 방법이 없으므로 그냥 통과한다.
 *
 * 로그인 화면·본인확인 화면처럼 로그인 전 화면에서는 잠그지 않는다.
 * React 바깥에서 <html> 에 직접 덮개를 붙인다(화면 전환과 무관하게 맨 위에 있어야 한다).
 */
import { isNativeApp, nativePlugins } from './bridge'

const LOCK_PREF = 'app_lock' // 'on'(기본) | 'off'
const UNLOCKED = 'app_unlocked' // sessionStorage — 앱을 완전히 닫으면 사라진다
const BG_AT = 'app_bg_at'
const LOCK_AFTER_MS = 5 * 60 * 1000
const APP_NAME = '기술박사의 농공노트'

const store = {
  get(key: string, fallback: string): string {
    try {
      return localStorage.getItem(key) ?? fallback
    } catch {
      return fallback
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* 무시 */
    }
  },
}

export function isAppLockEnabled(): boolean {
  return store.get(LOCK_PREF, 'on') !== 'off'
}

export function setAppLockEnabled(on: boolean) {
  store.set(LOCK_PREF, on ? 'on' : 'off')
  // 방금 설정을 바꾼 사람은 이미 앱 안에 있다 — 바로 다시 묻지 않는다.
  markUnlocked()
}

/** 방금 로그인했거나 인증을 마쳤다 — 이번 실행에서는 다시 묻지 않는다. */
export function markUnlocked() {
  try {
    sessionStorage.setItem(UNLOCKED, '1')
  } catch {
    /* 무시 */
  }
}

/** 기기가 생체인증(또는 기기 암호)으로 잠글 수 있는가. 앱이 아니면 false. */
export async function canUseAppLock(): Promise<boolean> {
  const bio = nativePlugins().BiometricAuthNative
  if (!bio) return false
  try {
    const check = await bio.checkBiometry()
    return check.isAvailable || !!check.deviceIsSecure
  } catch {
    return false
  }
}

/** 로그인 전 화면(잠그지 않는 화면)인가. */
function isPublicScreen(): boolean {
  const p = location.pathname
  return p === '/' || p.startsWith('/login') || p.startsWith('/verify') || p === '/terms' || p === '/privacy'
}

let cover: HTMLDivElement | null = null
let authenticating = false

function showCover(withButton: boolean) {
  if (!cover) {
    cover = document.createElement('div')
    cover.setAttribute('role', 'dialog')
    cover.setAttribute('aria-modal', 'true')
    cover.setAttribute('aria-label', '앱 잠금')
    cover.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;background:#faf9f5;display:flex;align-items:center;' +
      'justify-content:center;padding:24px;text-align:center;font-family:Paperlogy,-apple-system,sans-serif;color:#141413'
    document.documentElement.appendChild(cover)
  }
  cover.innerHTML =
    '<div style="max-width:320px">' +
    '<div style="width:64px;height:64px;margin:0 auto 16px;border-radius:16px;background:#f7e9e2;display:flex;align-items:center;justify-content:center">' +
    '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#8a4732" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>' +
    '</div>' +
    `<p style="font-size:18px;font-weight:700;margin:0 0 6px">${APP_NAME}</p>` +
    (withButton
      ? '<p style="font-size:14px;color:#55534e;margin:0 0 20px">본인 확인 후 앱을 엽니다.</p>' +
        '<button type="button" data-act="unlock" style="min-width:180px;height:48px;border:0;border-radius:10px;background:#a9583e;color:#faf9f5;font-size:16px;font-weight:600;font-family:inherit">잠금 해제</button>'
      : '') +
    '</div>'
  if (withButton) {
    cover.querySelector<HTMLButtonElement>('[data-act="unlock"]')!.onclick = () => void unlock()
  }
}

function hideCover() {
  cover?.remove()
  cover = null
}

async function unlock() {
  if (authenticating) return
  authenticating = true
  try {
    const bio = nativePlugins().BiometricAuthNative
    if (!bio) {
      // 플러그인이 없는 빌드: 잠글 수 없으므로 통과.
      markUnlocked()
      hideCover()
      return
    }
    const check = await bio.checkBiometry()
    if (!check.isAvailable && !check.deviceIsSecure) {
      markUnlocked()
      hideCover()
      return
    }
    await bio.internalAuthenticate({
      reason: '본인 확인 후 앱을 엽니다',
      cancelTitle: '취소',
      allowDeviceCredential: true,
      iosFallbackTitle: '기기 암호 사용',
      androidTitle: '농공노트 잠금 해제',
      androidSubtitle: '지문·얼굴 또는 기기 잠금으로 확인합니다',
      androidConfirmationRequired: false,
    })
    markUnlocked()
    hideCover()
  } catch {
    showCover(true) // 취소·실패: 버튼을 보여 주고 다시 시도하게 한다
  } finally {
    authenticating = false
  }
}

function needsLock(): boolean {
  if (!isAppLockEnabled() || isPublicScreen()) return false
  try {
    return sessionStorage.getItem(UNLOCKED) !== '1'
  } catch {
    return false
  }
}

/** 앱이 시작될 때 한 번 부른다. 정리 함수를 돌려준다. */
export function startAppLock(): () => void {
  if (!isNativeApp()) return () => undefined

  if (needsLock()) {
    showCover(false)
    void unlock()
  }

  let listener: { remove: () => Promise<void> } | null = null
  const { App } = nativePlugins()
  // 앱에 주입된 addListener 는 Promise 가 아니라 { remove } 를 바로 돌려준다 — Promise.resolve 로 감싼다.
  void Promise.resolve(
    App?.addListener('appStateChange', (state) => {
      if (!state.isActive) {
        // 나갈 때: 시각을 남기고, 앱 전환 화면에 내용이 보이지 않게 가린다.
        store.set(BG_AT, String(Date.now()))
        if (isAppLockEnabled() && !isPublicScreen()) showCover(false)
        return
      }
      const at = Number(store.get(BG_AT, '0'))
      if (at && Date.now() - at > LOCK_AFTER_MS) {
        try {
          sessionStorage.removeItem(UNLOCKED)
        } catch {
          /* 무시 */
        }
      }
      if (needsLock()) void unlock()
      else hideCover()
    })
  ).then((l) => {
    listener = l ?? null
  })

  return () => {
    void listener?.remove()
  }
}
