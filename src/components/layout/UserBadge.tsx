'use client'

import { createContext, useContext } from 'react'
import Link from 'next/link'
import { BadgeCheck, User } from 'lucide-react'

interface UserInfo {
  signedIn: boolean
  verified: boolean
  companyId: string | null
}

const UserContext = createContext<UserInfo | null>(null)

/** 로그인한 사용자의 표시 정보를 화면 머리(Header)에 전달한다. */
export function UserProvider({ value, children }: { value: UserInfo; children: React.ReactNode }) {
  return <UserContext.Provider value={value}>{children}</UserContext.Provider>
}

/**
 * 화면 오른쪽 위의 회사 계정 아이디 버튼.
 * 인증된 회사 메일(@ekr.or.kr) 앞 아이디를 표시하고, 누르면 회원정보(더보기)로 간다.
 */
export function UserBadge() {
  const user = useContext(UserContext)
  if (!user?.signedIn) return null
  const label = user.companyId || '내 정보'
  return (
    <Link
      href="/more"
      className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border border-gray-300 bg-white text-xs font-medium text-gray-800 hover:border-primary-600 hover:text-primary-700 transition-colors shrink-0 max-w-[160px]"
      aria-label={user.companyId ? `회사 계정 ${user.companyId}, 내 정보 보기` : '내 정보 보기'}
      title={user.companyId ? `${user.companyId}` : '내 정보'}
    >
      {user.verified ? (
        <BadgeCheck size={14} aria-hidden="true" className="text-status-success-ink shrink-0" />
      ) : (
        <User size={14} aria-hidden="true" className="shrink-0" />
      )}
      <span className="truncate">{label}</span>
    </Link>
  )
}
