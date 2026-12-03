-- 화면 우측 상단 표시용 회사 계정 아이디(company_id, @ekr.or.kr 앞부분) 컬럼 추가
--
-- 사번·직원 명부는 여전히 보관하지 않으며,
-- 인증을 완료한 @ekr.or.kr 앞 아이디만 profiles.company_id 에 저장해 헤더 배지에 표시한다.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS company_id TEXT;

ALTER TABLE public.employee_verify_codes
  ADD COLUMN IF NOT EXISTS company_id TEXT;

-- 일반 사용자가 클라이언트 SDK 로 company_id 를 임의 변조할 수 없도록 트리거 보호 추가
CREATE OR REPLACE FUNCTION public.protect_profile_access_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), 'service_role') IN ('service_role', 'supabase_admin')
     OR current_user IN ('postgres', 'supabase_admin', 'service_role')
     OR public.is_admin() THEN
    RETURN NEW;
  END IF;
  IF NEW.access_status IS DISTINCT FROM OLD.access_status
     OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.company_email_hash IS DISTINCT FROM OLD.company_email_hash
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
     OR NEW.verify_failed_count IS DISTINCT FROM OLD.verify_failed_count
     OR NEW.verify_locked_until IS DISTINCT FROM OLD.verify_locked_until THEN
    RAISE EXCEPTION '이 항목은 직접 바꿀 수 없습니다.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
