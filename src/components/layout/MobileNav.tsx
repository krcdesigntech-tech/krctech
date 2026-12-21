'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BookOpen, ClipboardCheck, GraduationCap, Menu, MessageSquareText, type LucideIcon } from 'lucide-react'
import { clsx } from 'clsx'

// 메뉴 아이콘은 모두 같은 선 아이콘(lucide)으로 맞춘다.
const NAV_ICON_SIZE = 20

/**
 * 모바일 하단 메뉴 — 자주 쓰는 네 가지(농공AI·실무요령·기술사노트·3급TEST)와 '더보기'.
 * 내 사업 · 자료실 · 관리 · 회원정보(로그아웃)는 더보기(/more) 화면에서 들어간다.
 */
const NAV_ITEMS: Array<{ href: string; label: string; icon: LucideIcon; match: (p: string) => boolean }> = [
  {
    href: '/dashboard',
    label: '농공AI',
    icon: MessageSquareText,
    // 주제별 가이드 상세(/legal/...)는 농공AI에 속한다.
    match: (p) => p === '/dashboard' || p.startsWith('/legal'),
  },
  { href: '/guidelines', label: '실무요령', icon: BookOpen, match: (p) => p.startsWith('/guidelines') },
  { href: '/notes', label: '기술사노트', icon: GraduationCap, match: (p) => p.startsWith('/notes') },
  { href: '/exam', label: '3급TEST', icon: ClipboardCheck, match: (p) => p.startsWith('/exam') },
  {
    href: '/more',
    label: '더보기',
    icon: Menu,
    // 더보기 안에서 들어가는 화면들도 더보기로 표시한다.
    match: (p) =>
      p === '/more' ||
      p.startsWith('/projects') ||
      p.startsWith('/documents') ||
      p.startsWith('/history') ||
      p.startsWith('/admin'),
  },
]

export function MobileNav() {
  const pathname = usePathname()
  // 탭을 누르는 순간 바로 활성 표시를 옮겨 체감 전환 지연을 없앤다.
  const [pendingHref, setPendingHref] = useState<string | null>(null)
  useEffect(() => {
    setPendingHref(null)
  }, [pathname])

  return (
    <nav
      aria-label="주 메뉴"
      className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-gray-200 flex pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
    >
      {NAV_ITEMS.map(({ href, label, icon: Icon, match }) => {
        const isActive = pendingHref ? pendingHref === href : match(pathname)
        return (
          <Link
            key={href}
            href={href}
            prefetch={true}
            onClick={() => {
              if (!match(pathname)) setPendingHref(href)
            }}
            aria-current={isActive ? 'page' : undefined}
            className={clsx(
              'flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-2 px-0.5 text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap',
              isActive ? 'text-primary-700 font-semibold' : 'text-gray-600 hover:text-gray-900'
            )}
          >
            <Icon size={NAV_ICON_SIZE} aria-hidden="true" />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
