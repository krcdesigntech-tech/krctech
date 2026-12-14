'use client'

import { useEffect, useState } from 'react'
import {
  BOOT_SPLASH_TIMEOUT_MS,
  isPageSettled,
  isSplashRoute,
  signalNativeReady,
  waitForFonts,
} from '@/lib/boot-splash'

/**
 * 첫 로딩 화면. 앱 시작 화면(mobile/scripts/render-assets.mjs 의 splashHtml)과 같은 배치·크기·색으로 그려
 * 네이티브 스플래시에서 끊김 없이 이어지고, 첫 화면이 준비되면 페이드아웃한 뒤 DOM 에서 빠진다.
 * 크기는 2732×2732 원본을 화면에 꽉 채운(cover) 비율 그대로다(--bs-u). 라이트·다크는 기기 설정을 따른다.
 * 조율 규칙은 src/lib/boot-splash.ts.
 */
export function BootSplash() {
  const [phase, setPhase] = useState<'show' | 'leaving' | 'gone'>('show')

  useEffect(() => {
    if (!isSplashRoute(location.pathname)) {
      setPhase('gone')
      requestAnimationFrame(() => requestAnimationFrame(() => signalNativeReady(false)))
      return
    }

    let cancelled = false
    let leaveTimer: ReturnType<typeof setTimeout> | undefined
    const fontsReady = waitForFonts()

    // 글꼴까지 준비되어 네이티브 그림과 똑같이 보일 때 앱에 신호를 준다(앱은 그때 네이티브 스플래시를 걷는다).
    fontsReady.then(() => {
      if (cancelled) return
      requestAnimationFrame(() => requestAnimationFrame(() => signalNativeReady(true)))
    })

    const leave = () => {
      if (cancelled) return
      cancelled = true
      observer.disconnect()
      clearTimeout(timeout)
      signalNativeReady(true)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          setPhase('leaving')
          leaveTimer = setTimeout(() => setPhase('gone'), 320)
        })
      )
    }

    const check = () => {
      if (!cancelled && isPageSettled()) fontsReady.then(leave)
    }
    const timeout = setTimeout(leave, BOOT_SPLASH_TIMEOUT_MS)
    const observer = new MutationObserver(check)
    observer.observe(document.body, { childList: true, subtree: true })
    check()

    return () => {
      cancelled = true
      observer.disconnect()
      clearTimeout(timeout)
      if (leaveTimer) clearTimeout(leaveTimer)
    }
  }, [])

  if (phase === 'gone') return null

  return (
    <div
      id="boot-splash"
      className={`boot-splash${phase === 'leaving' ? ' leaving' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="농공노트 불러오는 중"
    >
      <div className="bs-canvas">
        <svg className="bs-bg" viewBox="0 0 2732 2732" aria-hidden="true">
          <defs>
            <pattern id="bsGrid" width="64" height="64" patternUnits="userSpaceOnUse">
              <path d="M 64 0 L 0 0 0 64" fill="none" className="bs-grid-line" strokeWidth="2" />
            </pattern>
            <radialGradient id="bsGridFade" cx="50%" cy="48%" r="34%">
              <stop offset="0%" stopColor="#fff" stopOpacity="1" />
              <stop offset="58%" stopColor="#fff" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
            <mask id="bsGridMask">
              <rect width="2732" height="2732" fill="url(#bsGridFade)" />
            </mask>
            <radialGradient id="bsGlow" cx="50%" cy="43%" r="24%">
              <stop offset="0%" className="bs-glow-in" />
              <stop offset="100%" className="bs-glow-out" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="2732" height="2732" fill="url(#bsGrid)" mask="url(#bsGridMask)" />
          <rect width="2732" height="2732" fill="url(#bsGlow)" />
        </svg>

        <div className="bs-safe">
          <div className="bs-tile">
            <svg viewBox="0 0 1024 1024" aria-hidden="true">
              <defs>
                <linearGradient id="bsIconBg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#A9583E" />
                  <stop offset="1" stopColor="#7A3E2B" />
                </linearGradient>
                <clipPath id="bsPage">
                  <rect x="330" y="220" width="420" height="584" rx="84" />
                </clipPath>
              </defs>
              <rect width="1024" height="1024" fill="url(#bsIconBg)" />
              <rect x="330" y="232" width="420" height="584" rx="84" fill="#000" opacity=".10" />
              <rect x="330" y="220" width="420" height="584" rx="84" fill="#FAF9F5" />
              {[340, 450, 560, 670].map((y) => (
                <path key={y} d={`M278 ${y} h70`} stroke="#F7E9E2" strokeWidth="40" strokeLinecap="round" />
              ))}
              <g clipPath="url(#bsPage)">
                <path d="M330 600 C 450 540, 600 540, 750 590 L750 804 L330 804 Z" fill="#F7E9E2" />
                <path d="M330 560 C 450 500, 600 500, 750 550" stroke="#CC785C" strokeWidth="22" strokeLinecap="round" fill="none" />
                <path d="M330 640 C 450 580, 600 580, 750 630" stroke="#E0A58E" strokeWidth="22" strokeLinecap="round" fill="none" />
                <path d="M330 730 C 400 700, 460 760, 540 730 S 680 700, 750 730" stroke="#5DB8A6" strokeWidth="26" strokeLinecap="round" fill="none" />
              </g>
              <rect x="410" y="320" width="200" height="30" rx="15" fill="#A9583E" />
              <rect x="410" y="390" width="140" height="30" rx="15" fill="#E3B9A6" />
            </svg>
          </div>
          <p className="bs-title">기술박사의 농공노트</p>
          <div className="bs-rule" />
          <p className="bs-tagline">
            농업토목 설계의 기준,
            <br />내 손안의 <span className="bs-accent">AI 실무 파트너</span>
          </p>
          <div className="bs-chips">
            <span className="bs-chip">AI 질문</span>
            <span className="bs-chip">실무요령</span>
            <span className="bs-chip">관계법령</span>
            <span className="bs-chip">기술사노트</span>
          </div>
          <p className="bs-footer">한국농어촌공사 농업토목 실무 워크스페이스</p>
          <div className="bs-progress" aria-hidden="true">
            <span className="bs-progress-bar" />
          </div>
        </div>
      </div>
    </div>
  )
}
