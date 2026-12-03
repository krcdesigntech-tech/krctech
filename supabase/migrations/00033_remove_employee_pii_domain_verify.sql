-- 사번·직원명부·회사 이메일 원문(PII) 영구 삭제 및 @ekr.or.kr 아이디 인증 전환
--
-- 1) employee_roster (사번 + 암호화 이메일 명부) 테이블을 영구 삭제한다.
-- 2) profiles.employee_number 컬럼(사번)을 영구 삭제한다.
-- 3) employee_verify_codes 에서 employee_number / roster_id 를 제거하고,
--    원문 이메일 대신 비가역 HMAC 해시(email_hash)만 임시 저장한다.
-- 4) protect_profile_access_fields() 트리거에서 삭제된 employee_number 참조를 제거한다.
-- 5) 한 회사 메일(@ekr.or.kr)이 두 계정에 중복 연결되지 않도록 company_email_hash 유니크 인덱스를 둔다.

-- 1) 트리거 먼저 갱신 (employee_number 컬럼 삭제 전후 오류 방지)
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
     OR NEW.company_email_hash IS DISTINCT FROM OLD.company_email_hash
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
     OR NEW.verify_failed_count IS DISTINCT FROM OLD.verify_failed_count
     OR NEW.verify_locked_until IS DISTINCT FROM OLD.verify_locked_until THEN
    RAISE EXCEPTION '이 항목은 직접 바꿀 수 없습니다.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- 2) 본인확인 임시 코드 표 정리 (기존 사번 기반 행 폐기 + email_hash 전환)
TRUNCATE TABLE public.employee_verify_codes;
DROP INDEX IF EXISTS public.idx_employee_verify_codes_employee;
ALTER TABLE public.employee_verify_codes
  DROP COLUMN IF EXISTS roster_id,
  DROP COLUMN IF EXISTS employee_number,
  ADD COLUMN IF NOT EXISTS email_hash TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_employee_verify_codes_email_hash
  ON public.employee_verify_codes (email_hash, created_at DESC);

-- 3) 직원 명부 테이블 영구 삭제 (사번·암호화 이메일 전량 파기)
DROP TABLE IF EXISTS public.employee_roster CASCADE;

-- 4) 프로필의 사번 컬럼 영구 삭제
DROP INDEX IF EXISTS public.idx_profiles_employee_number;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS employee_number;

-- 5) 회사 메일 해시 중복 방지 (원문 이메일은 저장하지 않음)
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_company_email_hash
  ON public.profiles (company_email_hash) WHERE company_email_hash IS NOT NULL;
