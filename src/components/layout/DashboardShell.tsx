'use client'

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Sidebar } from './Sidebar'
import { MobileNav } from './MobileNav'

const STORAGE_KEY = 'krctech:sidebar-collapsed'

interface DashboardShellProps {
  role: 'engineer' | 'manager' | 'admin'
  children: ReactNode
}

/**
 * 대시보드 공통 껍데기 — iPad·데스크톱 사이드바 접기/펼치기와 가로·세로 safe-area 를 관리한다.
 * 단축키 ⌘\ 또는 Ctrl+\ 로도 사이드바를 접거나 펼 수 있다(iPad 외장 키보드·PC 지원).
 */
export function DashboardShell({ role, children }: DashboardShellProps) {
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === '1') {
        setCollapsed(true)
      }
    } catch {
      // storage 접근 불가 환경 무시
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault()
        setCollapsed((prev) => {
          const next = !prev
          try {
            window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
          } catch {
            // 무시
          }
          return next
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
      } catch {
        // 무시
      }
      return next
    })
  }

  const shellStyle = {
    '--sidebar-w': collapsed ? '68px' : '240px',
  } as CSSProperties

  return (
    <div className="min-h-[100dvh] bg-surface-soft" style={shellStyle}>
      <Sidebar role={role} collapsed={collapsed} onToggleCollapse={toggleCollapsed} />
      <div className="pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:pl-[calc(var(--sidebar-w)+env(safe-area-inset-left))] pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-[env(safe-area-inset-bottom)] print:pl-0 print:pr-0 print:pb-0 transition-[padding-left] duration-200 ease-out">
        {children}
      </div>
      <MobileNav />
    </div>
  )
}
