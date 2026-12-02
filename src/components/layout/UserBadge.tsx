'use client'

import { createContext, useContext } from 'react'
import Link from 'next/link'
import { IdCard } from 'lucide-react'

interface UserInfo {
  /** 본인확인으로 연결된 사번. 없으면 null */
  employeeNumber: string | null
}

const UserContext = createContext<UserInfo | null>(null)

/** 로그인한 사용자의 표시 정보를 화면 머리(Header)에 전달한다. */
export function UserProvider({ value, children }: { value: UserInfo; children: React.ReactNode }) {
  return <UserContext.Provider value={value}>{children}</UserContext.Provider>
}

/**
 * 화면 오른쪽 위의 사번 표시. 누르면 회원정보(더보기)로 간다.
 * 로그인 화면처럼 사용자 정보가 없는 곳에서는 아무것도 그리지 않는다.
 */
export function UserBadge() {
  const user = useContext(UserContext)
  if (!user?.employeeNumber) return null
  return (
    <Link
      href="/more"
      className="inline-flex items-center gap-1.5 h-7 px-2 min-[400px]:px-2.5 rounded-full border border-gray-300 bg-white text-xs font-medium text-gray-800 hover:border-primary-600 hover:text-primary-700 transition-colors shrink-0"
      aria-label={`사번 ${user.employeeNumber} · 회원정보 보기`}
    >
      <IdCard size={14} aria-hidden="true" className="hidden min-[400px]:block" />
      <span className="tracking-wide tabular-nums">{user.employeeNumber}</span>
    </Link>
  )
}
