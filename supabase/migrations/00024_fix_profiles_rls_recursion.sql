-- profiles RLS 무한 재귀 수정
--
-- 문제: "Admins can view all profiles" 정책이 USING 절에서 public.profiles 를 다시
--       조회 → 같은 정책이 재평가되어 42P17 (infinite recursion) 발생.
--       documents / activity_logs / legal_* / permit_rules 등 다른 테이블의
--       관리자 정책도 profiles 를 조회하므로 함께 실패했다.
--
-- 해결: 관리자 여부를 SECURITY DEFINER 함수로 판정 (함수 내부 조회는 RLS 를 우회).
--       profiles 정책만 고치면 다른 테이블의 EXISTS(… FROM profiles …) 도
--       더 이상 재귀하지 않는다.

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- 정책은 anon 요청에서도 평가되므로 anon 실행 권한도 필요 (anon 은 auth.uid() 가 NULL → false).
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;

CREATE POLICY "Admins can view all profiles"
  ON public.profiles FOR SELECT
  USING (public.is_admin());
