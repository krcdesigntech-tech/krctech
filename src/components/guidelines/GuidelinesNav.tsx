'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { clsx } from 'clsx'

const TABS = [
  { href: '/guidelines', label: '홈', match: (p: string) => p === '/guidelines' },
  {
    href: '/guidelines/1',
    label: '목차',
    match: (p: string) => /^\/guidelines\/(\d|s\/)/.test(p),
  },
  { href: '/guidelines/search', label: '검색', match: (p: string) => p.startsWith('/guidelines/search') },
  { href: '/guidelines/terms', label: '용어', match: (p: string) => p.startsWith('/guidelines/terms') },
  { href: '/guidelines/tables', label: '표 모음', match: (p: string) => p.startsWith('/guidelines/tables') },
  { href: '/guidelines/facilities', label: '시설정보', match: (p: string) => p.startsWith('/guidelines/facilities') },
]

/** 실무요령 안의 화면 이동 (헤더 바로 아래) — 프리페치 + 클릭 즉시 활성 표시 */
export function GuidelinesNav() {
  const pathname = usePathname()
  const [pendingHref, setPendingHref] = useState<string | null>(null)
  useEffect(() => {
    setPendingHref(null)
  }, [pathname])

  return (
    <nav aria-label="실무요령 메뉴" className="bg-white border-b border-gray-200 print:hidden">
      <ul className="flex gap-1 overflow-x-auto px-3 sm:px-5 [scrollbar-width:none]">
        {TABS.map((t) => {
          const active = pendingHref ? pendingHref === t.href : t.match(pathname)
          return (
            <li key={t.href} className="shrink-0">
              <Link
                href={t.href}
                prefetch={true}
                onClick={() => {
                  if (!t.match(pathname)) setPendingHref(t.href)
                }}
                aria-current={active ? 'page' : undefined}
                className={clsx(
                  'inline-flex items-center h-11 px-3 text-sm font-medium border-b-2 transition-colors',
                  active
                    ? 'border-primary-600 text-primary-700 font-semibold'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                )}
              >
                {t.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
