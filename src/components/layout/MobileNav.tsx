'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { BookOpen, ClipboardList, LogOut, ShieldCheck } from 'lucide-react'
import { clsx } from 'clsx'
import { createClient } from '@/lib/supabase/client'

interface Props {
  role?: 'engineer' | 'manager' | 'admin'
}

const NAV_ITEMS: Array<{ href: string; label: string; iconSrc?: string }> = [
  { href: '/projects', label: '내 사업' },
  { href: '/dashboard', label: 'AI 질문', iconSrc: '/icons/nav-legal-ai.png' },
  { href: '/guidelines', label: '실무요령' },
  { href: '/documents', label: '자료실', iconSrc: '/icons/nav-documents.png' },
]

function isNavActive(href: string, pathname: string): boolean {
  // 주제별 가이드 상세(/legal/...)는 AI 질문 메뉴에 속한다.
  if (href === '/dashboard') {
    return pathname === '/dashboard' || pathname.startsWith('/legal')
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}

const itemClass = (active: boolean) =>
  clsx(
    'flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium transition-colors',
    active ? 'text-primary-700 font-semibold' : 'text-gray-600 hover:text-gray-900'
  )

export function MobileNav({ role = 'engineer' }: Props) {
  const pathname = usePathname()
  const router = useRouter()

  async function handleSignOut() {
    await createClient().auth.signOut()
    router.push('/login')
  }

  return (
    <nav
      aria-label="주 메뉴"
      className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-gray-200 flex pb-[env(safe-area-inset-bottom)]"
    >
      {NAV_ITEMS.map((item) => {
        const isActive = isNavActive(item.href, pathname)
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? 'page' : undefined}
            className={itemClass(isActive)}
          >
            {item.iconSrc ? (
              <Image
                src={item.iconSrc}
                alt=""
                aria-hidden="true"
                width={24}
                height={24}
                className={clsx(
                  'h-6 w-6 shrink-0 rounded-md object-cover transition-opacity',
                  isActive ? 'opacity-100' : 'opacity-75'
                )}
              />
            ) : item.href === '/guidelines' ? (
              <BookOpen size={22} aria-hidden="true" />
            ) : (
              <ClipboardList size={22} aria-hidden="true" />
            )}
            {item.label}
          </Link>
        )
      })}
      {role === 'admin' && (
        <Link
          href="/admin"
          aria-current={pathname.startsWith('/admin') ? 'page' : undefined}
          className={itemClass(pathname.startsWith('/admin'))}
        >
          <ShieldCheck size={22} aria-hidden="true" />
          관리
        </Link>
      )}
      <button type="button" onClick={handleSignOut} className={itemClass(false)}>
        <LogOut size={22} aria-hidden="true" />
        로그아웃
      </button>
    </nav>
  )
}
