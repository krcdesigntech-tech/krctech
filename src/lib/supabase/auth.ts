import { cache } from 'react'
import { createClient } from './server'
import { createAdminClient } from './admin'
import type { UserRole } from '@/types/database.types'

/**
 * 한 요청(렌더) 안에서 getUser() / profile 조회를 중복 호출하지 않도록 React cache로 메모이즈한다.
 * 레이아웃과 페이지가 같은 요청에서 함께 렌더되므로 호출이 1회로 합쳐진다.
 */
export const getCurrentUser = cache(async () => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user
})

/**
 * 프로필은 관리 클라이언트로 읽는다. id 는 위에서 검증된 로그인 사용자 것만 쓰므로 안전하고,
 * profiles RLS 정책 상태와 무관하게 역할 판정이 동작한다.
 */
export const getCurrentProfile = cache(async () => {
  const user = await getCurrentUser()
  if (!user) return null
  const { data } = await createAdminClient()
    .from('profiles')
    .select('full_name, role, access_status, employee_number, verified_at')
    .eq('id', user.id)
    .maybeSingle()
  return data as {
    full_name: string | null
    role: UserRole
    access_status: 'pending' | 'verified'
    employee_number: string | null
    verified_at: string | null
  } | null
})

/** 검증된 사용자 id 의 역할. 프로필이 없으면 engineer. */
export async function getUserRole(userId: string): Promise<UserRole> {
  const { data } = await createAdminClient()
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle()
  const role = (data as { role?: UserRole } | null)?.role
  return role === 'admin' || role === 'manager' ? role : 'engineer'
}

/** 본인확인 완료 또는 관리자인지 확인한다(미들웨어 외 API 심층 방어용). */
export async function isVerifiedAccount(userId: string): Promise<boolean> {
  const { data } = await createAdminClient()
    .from('profiles')
    .select('role, access_status')
    .eq('id', userId)
    .maybeSingle()
  const row = data as { role?: UserRole; access_status?: string } | null
  return row?.role === 'admin' || row?.access_status === 'verified'
}
