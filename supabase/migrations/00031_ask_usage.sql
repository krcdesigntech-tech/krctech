-- AI 질문 하루 사용량 (계정별)
--
-- 질문 기록(qa_logs)으로 세면 사용자가 기록을 지워 제한을 피할 수 있으므로 따로 센다.
-- 하루의 경계는 한국 시간 0시다(day 는 서버가 한국 날짜로 넘긴다).
CREATE TABLE IF NOT EXISTS public.ask_usage (
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day         DATE NOT NULL,
  count       INT NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, day)
);

ALTER TABLE public.ask_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ask_usage FROM anon, authenticated;
DROP POLICY IF EXISTS "Verified users only" ON public.ask_usage;
CREATE POLICY "Verified users only" ON public.ask_usage AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.is_verified())) WITH CHECK ((SELECT public.is_verified()));

-- 한 번 쓰기: 한도 안이면 1 올리고 올린 뒤의 횟수를, 한도를 넘으면 NULL 을 돌려준다.
-- 한 문장으로 처리해 동시에 여러 요청이 와도 한도를 넘지 않는다.
CREATE OR REPLACE FUNCTION public.consume_ask_quota(p_user UUID, p_day DATE, p_limit INT)
RETURNS INT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.ask_usage AS u (user_id, day, count)
  VALUES (p_user, p_day, 1)
  ON CONFLICT (user_id, day) DO UPDATE
    SET count = u.count + 1, updated_at = NOW()
    WHERE u.count < p_limit
  RETURNING u.count;
$$;

-- 답변을 만들지 못한 질문은 횟수에서 뺀다.
CREATE OR REPLACE FUNCTION public.refund_ask_quota(p_user UUID, p_day DATE)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.ask_usage SET count = GREATEST(count - 1, 0), updated_at = NOW()
  WHERE user_id = p_user AND day = p_day;
$$;

REVOKE ALL ON FUNCTION public.consume_ask_quota(UUID, DATE, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refund_ask_quota(UUID, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ask_quota(UUID, DATE, INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.refund_ask_quota(UUID, DATE) TO service_role;
