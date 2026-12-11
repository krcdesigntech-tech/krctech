'use client'

import { useEffect } from 'react'
import { isNativeApp, nativePlatform, nativePlugins, openExternal, shareDownload } from '@/lib/native/bridge'
import { startAppLock } from '@/lib/native/app-lock'

/**
 * 앱(iOS·Android) 안에서만 켜지는 동작. 웹 브라우저에서는 아무것도 하지 않는다.
 *   - <html> 에 is-native-app / is-ios / is-android 클래스 (앱 전용 스타일용)
 *   - 입력창을 눌렀을 때 화면이 확대된 채 남는 것을 막는다(앱에서만)
 *   - 바깥 주소 링크는 시스템 브라우저로
 *   - 파일 내려받기 링크는 공유창으로
 *   - 안드로이드 뒤로가기 버튼: 앞 화면이 있으면 뒤로, 없으면 앱 종료
 *   - 생체인증 잠금 (src/lib/native/app-lock.ts)
 */
export function NativeRuntime() {
  useEffect(() => {
    if (!isNativeApp()) return
    // 화면이 처음 그려졌음을 앱에 알린다. 앱(MainActivity·SceneDelegate)은 이 값이 켜질 때까지
    // 스플래시를 유지해, 페이지를 받는 동안 흰 화면이 보이지 않게 한다.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      ;(window as Window & { __krcAppReady?: boolean }).__krcAppReady = true
    }))
    const platform = nativePlatform()
    document.documentElement.classList.add('is-native-app', `is-${platform}`)

    // 글자 16px 미만 입력창을 누르면 iOS 가 화면을 확대하고 그대로 둔다 → 배율을 1 로 묶는다.
    let viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
    if (!viewport) {
      viewport = document.createElement('meta')
      viewport.name = 'viewport'
      document.head.appendChild(viewport)
    }
    viewport.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover')

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a) return
      const href = a.getAttribute('href') || ''
      if (!href || href.startsWith('#') || href.startsWith('javascript:')) return
      let url: URL
      try {
        url = new URL(href, location.href)
      } catch {
        return
      }
      if (!/^https?:$/.test(url.protocol)) return

      if (url.origin !== location.origin) {
        // 바깥 사이트(법제처 원문 등)는 앱 밖에서 연다.
        e.preventDefault()
        void openExternal(url.href)
        return
      }
      // 사이트 안의 파일(내보내기 등)은 공유창으로.
      if (a.hasAttribute('download') || /\/export(\/|$|\?)/.test(url.pathname + url.search)) {
        e.preventDefault()
        shareDownload(url.href, a.getAttribute('download') || undefined).catch((err) => {
          window.alert((err as Error).message || '파일을 저장하지 못했습니다.')
        })
      }
    }
    document.addEventListener('click', onClick)

    const stopLock = startAppLock()

    let backListener: { remove: () => Promise<void> } | null = null
    const { App } = nativePlugins()
    if (platform === 'android' && App) {
      // addListener 는 앱에서 Promise 가 아닌 { remove } 를 바로 돌려준다.
      void Promise.resolve(
        App.addListener('backButton', (ev) => {
          if (ev?.canGoBack) window.history.back()
          else void App.exitApp()
        })
      ).then((l) => {
        backListener = l
      })
    }

    return () => {
      document.removeEventListener('click', onClick)
      stopLock()
      void backListener?.remove()
    }
  }, [])

  return null
}
