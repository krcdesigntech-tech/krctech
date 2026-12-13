import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import type { Person } from '@/lib/admin/activity'

export const COMPANY_DOMAIN = 'ekr.or.kr'

export function companyAccount(p: Pick<Person, 'company_id'> | null | undefined): string | null {
  return p?.company_id ? `${p.company_id}@${COMPANY_DOMAIN}` : null
}

export function StatusBadge({ person }: { person: Pick<Person, 'role' | 'access_status'> | null | undefined }) {
  if (!person) return <Badge tone="gray">탈퇴/알 수 없음</Badge>
  if (person.role === 'admin') return <Badge tone="purple">관리자</Badge>
  if (person.access_status === 'verified') return <Badge tone="green">본인확인</Badge>
  return <Badge tone="amber">확인 전</Badge>
}

function Badge({ tone, children }: { tone: 'gray' | 'purple' | 'green' | 'amber'; children: React.ReactNode }) {
  const cls = {
    gray: 'bg-gray-100 text-gray-700',
    purple: 'bg-purple-100 text-purple-800',
    green: 'bg-green-100 text-green-800',
    amber: 'bg-amber-100 text-amber-900',
  }[tone]
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{children}</span>
}

/** 사람 한 줄: 이름(또는 구글 메일), 회사 계정, 상태. 누르면 사용자 상세로 */
export function PersonLine({ person, userId }: { person: Person | null | undefined; userId: string | null }) {
  const company = companyAccount(person)
  const name = person?.full_name || person?.email || '알 수 없는 사용자'
  const body = (
    <span className="flex min-w-0 flex-col">
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate font-medium text-gray-900">{name}</span>
        <StatusBadge person={person} />
      </span>
      <span className="truncate text-xs text-gray-600">
        {company ? <span className="text-gray-800">{company}</span> : '회사 계정 없음'}
        {person?.email && person.full_name ? <span> · {person.email}</span> : null}
      </span>
    </span>
  )
  if (!userId || !person) return body
  return (
    <Link href={`/admin/users/${userId}`} className="min-w-0 hover:underline">
      {body}
    </Link>
  )
}

export function AdminHeader({ title, sub, back = '/admin' }: { title: string; sub?: string; back?: string | null }) {
  return (
    <div className="mb-5 md:mb-8">
      {back && (
        <Link href={back} className="mb-3 inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
          <ArrowLeft size={14} aria-hidden="true" />
          {back === '/admin' ? '관리자 패널' : '뒤로'}
        </Link>
      )}
      <h1 className="text-xl font-bold text-gray-900 md:text-2xl">{title}</h1>
      {sub && <p className="mt-1 text-sm text-gray-600">{sub}</p>}
    </div>
  )
}

export function Panel({ title, right, children }: { title?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mb-4 rounded-card border border-gray-200 bg-white p-4 md:p-6">
      {(title || right) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-base font-semibold text-gray-900">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  )
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-8 text-center text-sm text-gray-600">{children}</p>
}
