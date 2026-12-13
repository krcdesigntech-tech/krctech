'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronDown } from 'lucide-react'
import Link from 'next/link'

interface UserRow {
  id: string
  full_name: string | null
  email: string
  role: 'engineer' | 'manager' | 'admin'
  department: string | null
  avatar_url: string | null
  created_at: string
  last_login: string | null
  company_id: string | null
  access_status: 'pending' | 'verified' | null
}

const ROLE_COLORS: Record<string, string> = {
  engineer: 'bg-gray-100 text-gray-600',
  manager: 'bg-blue-100 text-blue-700',
  admin: 'bg-purple-100 text-purple-700',
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/admin/users')
      .then((r) => r.json())
      .then((d) => setUsers(d.users ?? []))
      .catch(() => setError('사용자 목록을 불러오지 못했습니다.'))
      .finally(() => setLoading(false))
  }, [])

  async function handleRoleChange(userId: string, role: 'engineer' | 'manager' | 'admin') {
    setUpdating(userId)
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? '권한 변경에 실패했습니다.')
        return
      }
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role } : u)))
    } catch {
      setError('권한 변경 중 오류가 발생했습니다.')
    } finally {
      setUpdating(null)
    }
  }

  function formatDate(iso: string | null) {
    if (!iso) return '없음'
    return new Date(iso).toLocaleString('ko-KR', {
      timeZone: 'Asia/Seoul',
      year: '2-digit',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  }

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-5 md:p-8">
      <div className="mb-6">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-4"
        >
          <ArrowLeft size={14} />
          관리자 패널
        </Link>
        <h1 className="text-xl font-bold text-gray-900 md:text-2xl">사용자 관리</h1>
        <p className="text-sm text-gray-600 mt-1">이름을 누르면 그 사람의 접속·질문 기록을 볼 수 있습니다</p>
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 bg-red-50 text-red-700 text-sm rounded-btn border border-red-200">
          {error}
        </div>
      )}

      <div className="bg-white rounded-card border border-gray-200 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-gray-600">불러오는 중...</div>
        ) : users.length === 0 ? (
          <div className="p-12 text-center text-sm text-gray-600">사용자가 없습니다.</div>
        ) : (
          <>
            {/* 휴대폰: 카드 목록 */}
            <ul className="divide-y divide-gray-100 md:hidden">
              {users.map((user) => (
                <li key={user.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <Link href={`/admin/users/${user.id}`} className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-gray-900">{user.full_name ?? user.email}</span>
                        <Status user={user} />
                      </p>
                      <p className="truncate text-xs text-gray-800">{companyAccount(user) ?? '회사 계정 없음'}</p>
                      <p className="truncate text-xs text-gray-600">{user.email}</p>
                    </Link>
                    <RoleSelect user={user} updating={updating} onChange={handleRoleChange} />
                  </div>
                  <p className="mt-1 text-[11px] text-gray-600">
                    마지막 로그인 {formatDate(user.last_login)} · 가입 {formatDate(user.created_at)}
                  </p>
                </li>
              ))}
            </ul>

            {/* 넓은 화면: 표 */}
            <table className="hidden w-full md:table">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-left text-xs font-semibold text-gray-600">
                  <th className="px-5 py-3">사용자</th>
                  <th className="px-5 py-3">회사 계정</th>
                  <th className="px-5 py-3">권한</th>
                  <th className="px-5 py-3">마지막 로그인</th>
                  <th className="px-5 py-3">가입일</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {users.map((user) => (
                  <tr key={user.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-5 py-3">
                      <Link href={`/admin/users/${user.id}`} className="block hover:underline">
                        <p className="text-sm font-medium text-gray-900">{user.full_name ?? '-'}</p>
                        <p className="text-xs text-gray-600">{user.email}</p>
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-sm text-gray-800">
                      <div className="flex items-center gap-1.5">
                        <span>{companyAccount(user) ?? '-'}</span>
                        <Status user={user} />
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <RoleSelect user={user} updating={updating} onChange={handleRoleChange} />
                    </td>
                    <td className="px-5 py-3 text-sm text-gray-600">{formatDate(user.last_login)}</td>
                    <td className="px-5 py-3 text-sm text-gray-600">{formatDate(user.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  )
}

function companyAccount(u: UserRow): string | null {
  return u.company_id ? `${u.company_id}@ekr.or.kr` : null
}

function Status({ user }: { user: UserRow }) {
  if (user.role === 'admin' || user.access_status === 'verified')
    return <span className="shrink-0 rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-medium text-green-800">본인확인</span>
  return <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">확인 전</span>
}

function RoleSelect({
  user,
  updating,
  onChange,
}: {
  user: UserRow
  updating: string | null
  onChange: (id: string, role: 'engineer' | 'manager' | 'admin') => void
}) {
  return (
    <div className="relative inline-flex shrink-0 items-center">
      <select
        aria-label={`${user.full_name ?? user.email} 권한`}
        value={user.role}
        onChange={(e) => onChange(user.id, e.target.value as 'engineer' | 'manager' | 'admin')}
        disabled={updating === user.id}
        className={`appearance-none pl-2.5 pr-7 py-1 text-xs font-medium rounded-full cursor-pointer border-0 focus:ring-2 focus:ring-primary/30 focus:outline-none ${ROLE_COLORS[user.role]}`}
      >
        <option value="engineer">일반</option>
        <option value="manager">매니저</option>
        <option value="admin">관리자</option>
      </select>
      <ChevronDown size={12} className="absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none opacity-60" />
    </div>
  )
}
