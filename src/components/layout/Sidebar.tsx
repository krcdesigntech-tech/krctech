'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { BookOpen, ClipboardList, ListChecks, LogOut, ShieldCheck, Scale } from 'lucide-react'
import { clsx } from 'clsx'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

const NAV_ITEMS = [
  { href: '/projects', label: '내 사업', iconSrc: null, adminOnly: false },
  { href: '/dashboard', label: 'AI 질문', iconSrc: '/icons/nav-legal-ai.png', adminOnly: false },
  { href: '/guidelines', label: '실무요령', iconSrc: null, adminOnly: false },
  { href: '/documents', label: '자료실', iconSrc: '/icons/nav-documents.png', adminOnly: false },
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

  async function handleSignOut() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <aside className="hidden md:flex fixed top-0 left-0 h-screen w-sidebar bg-white border-r border-gray-200 flex-col z-30">
      {/* Org label + Logo */}
      <div className="px-5 py-5 border-b border-gray-100">
        <p className="text-[11px] font-medium text-gray-500 tracking-wide leading-tight mb-2">
          한국농어촌공사 기후대응처
        </p>
        <div className="flex items-center gap-2.5">
          <Image
            src="/icons/brand-mark.png"
            alt=""
            aria-hidden="true"
            width={36}
            height={36}
            className="h-9 w-9 shrink-0 rounded-lg object-cover shadow-sm"
            priority
          />
          <p className="font-serif text-[15px] font-semibold text-gray-900 leading-snug">
            KRC 조사설계 법령 및 인허가 검토 가이드
          </p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.filter(({ adminOnly }) => !adminOnly || role === 'admin').map(({ href, label, iconSrc }) => {
          const isActive = isNavActive(href, pathname)
          return (
            <Link
              key={href}
              href={href}
              aria-current={isActive ? 'page' : undefined}
              className={clsx(
                'flex items-center gap-3 px-3 py-2.5 rounded-btn text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary-light text-primary-700 font-semibold'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
              )}
            >
              {iconSrc ? (
                <Image
                  src={iconSrc}
                  alt=""
                  aria-hidden="true"
                  width={28}
                  height={28}
                  className={clsx(
                    'h-7 w-7 shrink-0 rounded-md object-cover transition-opacity',
                    isActive ? 'opacity-100' : 'opacity-80'
                  )}
                />
              ) : href === '/guidelines' ? (
                <BookOpen size={22} aria-hidden="true" className={isActive ? 'text-primary-700' : 'text-gray-500'} />
              ) : (
                <ClipboardList size={22} aria-hidden="true" className={isActive ? 'text-primary-700' : 'text-gray-500'} />
              )}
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
              <ShieldCheck size={18} />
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
              <Scale size={18} />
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
              <ListChecks size={18} />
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
          <LogOut size={18} />
          로그아웃
        </button>
      </div>
    </aside>
  )
}
