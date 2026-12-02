export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import {
  BadgeCheck,
  ChevronRight,
  ClipboardList,
  FolderOpen,
  History,
  ListChecks,
  Scale,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react'
import { getCurrentUser } from '@/lib/supabase/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { Header } from '@/components/layout/Header'
import { Badge } from '@/components/ui/Badge'
import { SignOutButton } from '@/components/layout/SignOutButton'
import { AppLockToggle } from '@/components/native/AppLockToggle'
import { DeleteAccountButton } from '@/components/layout/DeleteAccountButton'

interface Item {
  href: string
  label: string
  desc: string
  icon: LucideIcon
}

const WORK: Item[] = [
  { href: '/projects', label: '내 사업', desc: '사업 조건으로 인허가 체크리스트 만들기', icon: ClipboardList },
  { href: '/documents', label: '자료실', desc: '공용 자료 · 내 문서 · 법령', icon: FolderOpen },
  { href: '/history', label: '질문 기록', desc: 'AI 질문과 답변 다시 보기 (30일 보관)', icon: History },
]

const ADMIN: Item[] = [
  { href: '/admin', label: '관리자 패널', desc: '사용자 · 이용 현황', icon: ShieldCheck },
  { href: '/admin/legal', label: '법령 매핑', desc: '주제별 법령 연결 관리', icon: Scale },
  { href: '/admin/permit-rules', label: '인허가 규칙', desc: '체크리스트 판정 규칙', icon: ListChecks },
]

const ROLE_LABEL = { admin: '관리자', manager: '매니저', engineer: '일반' } as const

function MenuList({ title, items }: { title: string; items: Item[] }) {
  return (
    <section aria-label={title}>
      <h2 className="px-1 mb-2 text-sm font-bold text-gray-700">{title}</h2>
      <ul className="rounded-card border border-gray-200 bg-white divide-y divide-gray-200">
        {items.map(({ href, label, desc, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex items-center gap-3.5 px-4 py-3.5 hover:bg-gray-100 transition-colors first:rounded-t-card last:rounded-b-card"
            >
              <span className="w-10 h-10 rounded-lg bg-primary-light flex items-center justify-center shrink-0">
                <Icon size={20} className="text-primary-700" aria-hidden="true" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-semibold text-gray-900">{label}</span>
                <span className="block text-[13px] text-gray-600 truncate">{desc}</span>
              </span>
              <ChevronRight size={18} className="text-gray-400 shrink-0" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * 더보기 — 모바일 하단 메뉴에 없는 화면과 회원정보를 한곳에 모은다.
 * (내 사업 · 자료실 · 관리 · 회원정보/로그아웃)
 */
export default async function MorePage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const { data } = await createAdminClient()
    .from('profiles')
    .select('full_name, role, access_status, employee_number, verified_at')
    .eq('id', user.id)
    .maybeSingle()
  const profile = data as {
    full_name: string | null
    role: keyof typeof ROLE_LABEL
    access_status: 'pending' | 'verified'
    employee_number: string | null
    verified_at: string | null
  } | null

  const isAdmin = profile?.role === 'admin'
  const name = profile?.full_name || user.email?.split('@')[0] || '사용자'
  // 사번은 뒤 3자리만 보인다.
  const maskedEmployee = profile?.employee_number ? `●●●●${profile.employee_number.slice(-3)}` : null

  return (
    <div>
      <Header title="더보기" />
      <div className="max-w-[640px] mx-auto px-4 sm:px-6 py-6 space-y-7">
        <MenuList title="업무" items={WORK} />
        {isAdmin && <MenuList title="관리" items={ADMIN} />}

        {/* 앱에서만 보인다 */}
        <AppLockToggle />

        <section aria-label="회원정보">
          <h2 className="px-1 mb-2 text-sm font-bold text-gray-700">회원정보</h2>
          <div className="rounded-card border border-gray-200 bg-white">
            <div className="px-4 py-4 flex items-start gap-3.5">
              <span className="w-10 h-10 rounded-full bg-gray-200 flex items-center justify-center shrink-0 font-bold text-gray-700">
                {name.slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-gray-900">{name}</span>
                  <Badge variant={isAdmin ? 'primary' : 'default'}>{ROLE_LABEL[profile?.role ?? 'engineer']}</Badge>
                </p>
                <p className="text-sm text-gray-600 break-all">{user.email}</p>
              </div>
            </div>
            <dl className="border-t border-gray-200 divide-y divide-gray-200 text-sm">
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <dt className="text-gray-600">본인확인</dt>
                <dd className="flex items-center gap-1.5 font-medium text-gray-900">
                  {profile?.access_status === 'verified' ? (
                    <>
                      <BadgeCheck size={16} className="text-status-success-ink" aria-hidden="true" />
                      완료
                      {profile.verified_at && (
                        <span className="text-gray-600 font-normal">
                          · {new Date(profile.verified_at).toLocaleDateString('ko-KR')}
                        </span>
                      )}
                    </>
                  ) : (
                    '확인 전'
                  )}
                </dd>
              </div>
              {maskedEmployee && (
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-gray-600">사번</dt>
                  <dd className="font-medium text-gray-900 tracking-wider">{maskedEmployee}</dd>
                </div>
              )}
            </dl>
            <div className="border-t border-gray-200 p-3">
              <SignOutButton />
            </div>
          </div>
        </section>

        <p className="text-center text-xs text-gray-600">
          <Link href="/terms" className="hover:underline">
            이용약관
          </Link>
          <span aria-hidden="true"> · </span>
          <Link href="/privacy" className="hover:underline">
            개인정보처리방침
          </Link>
        </p>
        <p className="text-center">
          <DeleteAccountButton />
        </p>
      </div>
    </div>
  )
}
