-- 직원 본인확인 (KRC 해외사업관리시스템과 같은 로그인 방식)
--
-- 구글 로그인만 받고, 처음 로그인한 계정은 '본인확인 전(pending)' 이다.
-- 사번을 넣으면 직원 명부에 등록된 그 사번의 회사 메일로 코드를 보내고,
-- 코드를 확인하면 '확인됨(verified)' 이 된다.
--
-- 이 마이그레이션은 또한 본인확인 전 계정이 DB 를 직접 읽지 못하게 막는다.
-- (화면을 거치지 않고 공개 키 + 자기 로그인 토큰으로 테이블을 조회하는 경로)
--
-- 선행: 00024 (public.is_admin()).

-- ── 1) 프로필: 본인확인 상태 ───────────────────────────────────────────────
-- 컬럼이 없을 때만 추가하고 기존 계정을 분류한다(재실행해도 다시 분류하지 않는다).
-- 기존 관리자는 확인됨, 그 밖의 기존 계정은 본인확인을 다시 받는다 — 지금까지는
-- 구글 계정만 있으면 누구나 가입할 수 있었기 때문이다.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'access_status'
  ) THEN
    ALTER TABLE public.profiles ADD COLUMN access_status TEXT NOT NULL DEFAULT 'pending';
    UPDATE public.profiles SET access_status = 'verified' WHERE role = 'admin';
  END IF;
END $$;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_access_status_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_access_status_check CHECK (access_status IN ('pending', 'verified'));

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS employee_number TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS company_email_hash TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS verify_failed_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS verify_locked_until TIMESTAMPTZ;

-- 한 사번은 한 계정에만.
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_employee_number
  ON public.profiles (employee_number) WHERE employee_number IS NOT NULL;

-- 본인이 자기 프로필을 고칠 수 있는 기존 정책("Users can update own profile")으로
-- access_status·role·사번을 스스로 바꾸지 못하게 한다. 이 값들은 서버(service_role)만 바꾼다.
CREATE OR REPLACE FUNCTION public.protect_profile_access_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- 서버(service_role)와 DB 관리 작업(SQL 편집기 등, JWT 없음)은 허용.
  IF COALESCE(auth.role(), 'service_role') IN ('service_role', 'supabase_admin')
     OR current_user IN ('postgres', 'supabase_admin', 'service_role')
     OR public.is_admin() THEN
    RETURN NEW;
  END IF;
  IF NEW.access_status IS DISTINCT FROM OLD.access_status
     OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.employee_number IS DISTINCT FROM OLD.employee_number
     OR NEW.company_email_hash IS DISTINCT FROM OLD.company_email_hash
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
     OR NEW.verify_failed_count IS DISTINCT FROM OLD.verify_failed_count
     OR NEW.verify_locked_until IS DISTINCT FROM OLD.verify_locked_until THEN
    RAISE EXCEPTION '이 항목은 직접 바꿀 수 없습니다.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_access_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_access_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_access_fields();

-- ── 2) 직원 명부 ───────────────────────────────────────────────────────────
-- 인사 자료(사번 · 회사 메일)를 scripts/import-employee-roster.mjs 로 넣는다.
-- 이름·부서는 없다. 이 표는 '이 사람이 직원인가'만 답한다.
-- 회사 메일은 ROSTER_PEPPER 로 암호화해 둔다(DB 만으로는 주소를 알 수 없다).
CREATE TABLE IF NOT EXISTS public.employee_roster (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_number       TEXT NOT NULL UNIQUE,
  email_enc             TEXT,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  claimed_user_id       UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  claimed_at            TIMESTAMPTZ,
  failed_attempt_count  INT NOT NULL DEFAULT 0,
  locked_until          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 3) 발송한 코드 ─────────────────────────────────────────────────────────
-- 코드 자체는 저장하지 않고 계정 id 와 함께 HMAC 한 값만 둔다.
-- roster_id 가 NULL 인 행은 명부에 없는 사번에 '보낸 척' 한 기록이다(응답을 같게 하려는 것).
CREATE TABLE IF NOT EXISTS public.employee_verify_codes (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  employee_number  TEXT NOT NULL,
  roster_id        UUID REFERENCES public.employee_roster(id) ON DELETE CASCADE,
  code_hash        TEXT NOT NULL,
  attempts         INT NOT NULL DEFAULT 0,
  expires_at       TIMESTAMPTZ NOT NULL,
  consumed_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_employee_verify_codes_user
  ON public.employee_verify_codes (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_employee_verify_codes_employee
  ON public.employee_verify_codes (employee_number, created_at DESC);

-- ── 4) 본인확인 시도 기록 (IP·전체 한도 계산과 사후 확인용) ────────────────
CREATE TABLE IF NOT EXISTS public.employee_verify_logs (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,          -- request | confirm | locked | invalid | unavailable ...
  success     BOOLEAN NOT NULL,
  ip_address  TEXT,
  note        TEXT,                   -- 사번은 남기지 않는다(상관 표식 tag 만)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_employee_verify_logs_recent
  ON public.employee_verify_logs (created_at DESC) WHERE success = FALSE;

-- 세 표 모두 서버(service_role)만 읽고 쓴다. 정책을 두지 않으면 RLS 가 모두 막는다.
ALTER TABLE public.employee_roster ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_verify_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_verify_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employee_roster, public.employee_verify_codes, public.employee_verify_logs
  FROM anon, authenticated;

-- ── 5) 본인확인 전 계정의 DB 직접 접근 차단 ────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_verified()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND (access_status = 'verified' OR role = 'admin')
  );
$$;
GRANT EXECUTE ON FUNCTION public.is_verified() TO anon, authenticated, service_role;

-- 모든 public 테이블에 '제한(RESTRICTIVE)' 정책을 건다. 제한 정책은 기존 허용 정책과
-- AND 로 결합되므로, 테이블마다 정책이 어떻게 돼 있든 본인확인 전 계정은 읽기·쓰기를 못 한다.
-- 예외: profiles — 본인확인 전에도 자기 상태를 읽어야 본인확인 화면을 띄울 수 있다.
-- 새 테이블을 만들면 이 블록을 다시 실행하거나 같은 정책을 직접 추가해야 한다.
DO $$
DECLARE
  t RECORD;
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'profiles'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
    EXECUTE format('DROP POLICY IF EXISTS "Verified users only" ON public.%I', t.relname);
    EXECUTE format(
      'CREATE POLICY "Verified users only" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      || 'USING ((SELECT public.is_verified())) WITH CHECK ((SELECT public.is_verified()))',
      t.relname
    );
  END LOOP;
END $$;

-- ── 6) 검색 함수는 서버만 부른다 ───────────────────────────────────────────
-- 두 함수는 SECURITY DEFINER 라 테이블 정책을 거치지 않는다. 지금까지는 실행 권한이
-- 모두에게 열려 있어서, match_document_chunks 는 로그인하지 않아도(공개 키만으로) 부를 수 있었고
-- filter_user_id 를 비우거나 남의 id 를 넣어 다른 사람의 문서 조각을 읽을 수 있었다.
-- 실행 권한을 service_role 로 좁힌다. 앱은 서버에서 관리 클라이언트로 부른다.
DO $$
DECLARE
  f RECORD;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN ('match_document_chunks', 'match_law_chunks')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
  END LOOP;
END $$;
