'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'

/** 화면을 옮길 때마다 서버에 조회 기록을 남긴다(/api/track). */
export function PageViewTracker() {
  const pathname = usePathname()
  const lastTracked = useRef<string>('')

  useEffect(() => {
    if (!pathname || lastTracked.current === pathname) return
    lastTracked.current = pathname
    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: pathname }),
      keepalive: true,
    }).catch(() => {})
  }, [pathname])

  return null
}
