'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  FolderOpen,
  History,
  GraduationCap,
  ListChecks,
  LogOut,
  MessageSquareText,
  ShieldCheck,
  Scale,
  type LucideIcon,
} from 'lucide-react'
import { clsx } from 'clsx'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

// 메뉴 아이콘은 모두 같은 선 아이콘(lucide)으로 맞춘다 — 크기·굵기·색이 한 벌로 보이도록.
const NAV_ICON_SIZE = 20

const NAV_ITEMS: Array<{ href: string; label: string; icon: LucideIcon; adminOnly: boolean }> = [
  { href: '/dashboard', label: '농공AI', icon: MessageSquareText, adminOnly: false },
  { href: '/guidelines', label: '실무요령', icon: BookOpen, adminOnly: false },
  { href: '/notes', label: '기술사노트', icon: GraduationCap, adminOnly: false },
  { href: '/exam', label: '4급TEST', icon: ClipboardCheck, adminOnly: false },
  { href: '/projects', label: '내 사업', icon: ClipboardList, adminOnly: false },
  { href: '/documents', label: '자료실', icon: FolderOpen, adminOnly: false },
  { href: '/history', label: '질문 기록', icon: History, adminOnly: false },
]

interface SidebarProps {
  role?: 'engineer' | 'manager' | 'admin'
}

function isNavActive(href: string, pathname: string): boolean {
  // 주제별 가이드 상세(/legal/...)는 AI 질문 메뉴에 속한다.
  if (href === '/dashboard') {
    return pathname === '/dashboard' || pathname.startsWith('/legal')
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function Sidebar({ role = 'engineer' }: SidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const supabase = createClient()
  const [pendingHref, setPendingHref] = useState<string | null>(null)

  useEffect(() => {
    setPendingHref(null)
  }, [pathname])

  async function handleSignOut() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <aside className="hidden md:flex fixed top-0 left-0 h-screen w-sidebar bg-white border-r border-gray-200 flex-col z-30">
      {/* 사이트 이름과 아이콘은 화면 머리(Header)에 있다. 여기에는 기관 이름만 둔다.
          높이는 화면 머리와 맞춘다. */}
      <div className="px-5 h-[61px] flex items-center border-b border-gray-200">
        <p className="text-xs font-medium text-gray-600 tracking-wide leading-tight">한국농어촌공사 기후대응처</p>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.filter(({ adminOnly }) => !adminOnly || role === 'admin').map(({ href, label, icon: Icon }) => {
          const isActive = pendingHref ? pendingHref === href : isNavActive(href, pathname)
          return (
            <Link
              key={href}
              href={href}
              prefetch={true}
              onClick={() => {
                if (!isNavActive(href, pathname)) setPendingHref(href)
              }}
              aria-current={isActive ? 'page' : undefined}
              className={clsx(
                'flex items-center gap-3 px-3 py-2.5 rounded-btn text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary-light text-primary-700 font-semibold'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
              )}
            >
              <Icon
                size={NAV_ICON_SIZE}
                aria-hidden="true"
                className={clsx('shrink-0', isActive ? 'text-primary-700' : 'text-gray-500')}
              />
              {label}
            </Link>
          )
        })}

        {/* Admin menu */}
        {role === 'admin' && (
          <div className="pt-3 mt-3 border-t border-gray-100">
            <p className="px-3 pb-1.5 text-xs font-semibold text-gray-500 tracking-wide">
              관리자
            </p>
            <Link
              href="/admin"
              className={clsx(
                'flex items-center gap-3 px-3 py-2.5 rounded-btn text-sm font-medium transition-colors',
                pathname === '/admin' || (pathname.startsWith('/admin/') && !pathname.startsWith('/admin/legal') && !pathname.startsWith('/admin/permit-rules'))
                  ? 'bg-primary-light text-primary-700 font-semibold'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
              )}
            >
              <ShieldCheck size={NAV_ICON_SIZE} aria-hidden="true" className="shrink-0" />
              관리자 패널
            </Link>
            <Link
              href="/admin/legal"
              className={clsx(
                'flex items-center gap-3 px-3 py-2.5 rounded-btn text-sm font-medium transition-colors',
                pathname.startsWith('/admin/legal')
                  ? 'bg-primary-light text-primary-700 font-semibold'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
              )}
            >
              <Scale size={NAV_ICON_SIZE} aria-hidden="true" className="shrink-0" />
              법령 매핑
            </Link>
            <Link
              href="/admin/permit-rules"
              className={clsx(
                'flex items-center gap-3 px-3 py-2.5 rounded-btn text-sm font-medium transition-colors',
                pathname.startsWith('/admin/permit-rules')
                  ? 'bg-primary-light text-primary-700 font-semibold'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
              )}
            >
              <ListChecks size={NAV_ICON_SIZE} aria-hidden="true" className="shrink-0" />
              인허가 규칙
            </Link>
          </div>
        )}
      </nav>

      {/* Bottom actions */}
      <div className="px-3 py-4 border-t border-gray-100 space-y-0.5">
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-btn text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition-colors"
        >
          <LogOut size={NAV_ICON_SIZE} aria-hidden="true" className="shrink-0" />
          로그아웃
        </button>
      </div>
    </aside>
  )
}
