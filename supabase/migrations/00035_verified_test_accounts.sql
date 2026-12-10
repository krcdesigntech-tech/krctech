-- 사전 승인 테스트 계정 목록 (직원 메일 @ekr.or.kr 인증 면제)
--
-- 1) public.verified_test_accounts: 관리자·서버만 접근 가능한 사전 승인 테스트 계정 테이블.
-- 2) handle_new_user() 트리거: Google OAuth 로 최초 로그인한 계정이 이 목록에 있으면
--    자동으로 access_status = 'verified' 로 승인한다(계정 삭제 후 재로그인해도 유지).
-- 3) 이미 가입되어 대기(pending) 중인 계정도 즉시 승인 상태로 갱신한다.

CREATE TABLE IF NOT EXISTS public.verified_test_accounts (
  email      TEXT PRIMARY KEY,
  company_id TEXT,
  note       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT verified_test_accounts_email_lower CHECK (email = lower(btrim(email)))
);

ALTER TABLE public.verified_test_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage verified_test_accounts" ON public.verified_test_accounts;
CREATE POLICY "Admins can manage verified_test_accounts"
  ON public.verified_test_accounts
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.verified_test_accounts (email, company_id, note)
VALUES
  ('krcoda123@gmail.com', 'krcoda123', '테스트 계정'),
  ('krcoda321@gmail.com', 'krcoda321', '테스트 계정')
ON CONFLICT (email) DO UPDATE SET
  company_id = EXCLUDED.company_id,
  note       = EXCLUDED.note;

-- Google OAuth 신규 가입 시 사전 승인 테스트 계정이면 자동으로 verified 처리
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_test_company_id TEXT;
  v_is_test_account BOOLEAN := FALSE;
  v_is_google       BOOLEAN := FALSE;
BEGIN
  v_is_google := (
    COALESCE(NEW.raw_app_meta_data->>'provider', '') = 'google'
    OR (
      jsonb_typeof(NEW.raw_app_meta_data->'providers') = 'array'
      AND (NEW.raw_app_meta_data->'providers') ? 'google'
    )
  );

  IF v_is_google AND NEW.email IS NOT NULL THEN
    SELECT company_id
      INTO v_test_company_id
      FROM public.verified_test_accounts
     WHERE email = lower(btrim(NEW.email));
    v_is_test_account := FOUND;
  END IF;

  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    avatar_url,
    access_status,
    company_id,
    verified_at
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(
      NEW.raw_user_meta_data->>'full_name',
      NEW.raw_user_meta_data->>'name',
      NEW.email
    ),
    NEW.raw_user_meta_data->>'avatar_url',
    CASE WHEN v_is_test_account THEN 'verified' ELSE 'pending' END,
    CASE WHEN v_is_test_account THEN v_test_company_id ELSE NULL END,
    CASE WHEN v_is_test_account THEN NOW() ELSE NULL END
  )
  ON CONFLICT (id) DO UPDATE SET
    email         = EXCLUDED.email,
    full_name     = COALESCE(EXCLUDED.full_name, profiles.full_name),
    avatar_url    = COALESCE(EXCLUDED.avatar_url, profiles.avatar_url),
    access_status = CASE WHEN v_is_test_account THEN 'verified' ELSE profiles.access_status END,
    company_id    = CASE WHEN v_is_test_account THEN COALESCE(profiles.company_id, v_test_company_id) ELSE profiles.company_id END,
    verified_at   = CASE WHEN v_is_test_account THEN COALESCE(profiles.verified_at, NOW()) ELSE profiles.verified_at END,
    updated_at    = NOW();
  RETURN NEW;
END;
$function$;

-- 이미 가입해 대기 중인 사전 승인 테스트 계정을 즉시 verified 상태로 전환
UPDATE public.profiles p
   SET access_status = 'verified',
       company_id    = COALESCE(p.company_id, t.company_id),
       verified_at   = COALESCE(p.verified_at, NOW()),
       updated_at    = NOW()
  FROM public.verified_test_accounts t
 WHERE lower(btrim(p.email)) = t.email;
