import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * 서버 전용 관리 클라이언트 (service_role 키, 쿠키 세션 없음).
 *
 * `createServiceClient()`(@/lib/supabase/server)는 요청 쿠키를 함께 넘기기 때문에 로그인한
 * 사용자의 세션이 실리면 RLS 가 적용될 수 있다. 권한 검사를 코드에서 직접 하고 RLS 와 무관하게
 * 동작해야 하는 곳(역할 조회, 문서 범위 검사, 만료 정리)은 이 클라이언트를 쓴다.
 *
 * 절대 클라이언트 컴포넌트에서 import 하지 말 것.
 */
let cached: SupabaseClient | null = null

export function createAdminClient(): SupabaseClient {
  if (cached) return cached
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Supabase 서버 환경 변수가 없습니다.')
  cached = createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return cached
}
