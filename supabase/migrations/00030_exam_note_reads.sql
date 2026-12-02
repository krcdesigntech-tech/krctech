-- 기술사노트 읽음 표시 (계정별)
--
-- 목차에서 항목마다 읽었는지 체크한다. 장·책의 진도는 이 표에서 센다.
--
-- exam_note_lectures 로의 외래키를 두지 않는다. 가져오기(scripts/import-exam-notes.mjs)는
-- 책 단위로 항목을 지우고 다시 넣으므로, 외래키가 있으면 책을 갱신할 때마다 읽음 표시가
-- 모두 지워진다. 항목은 (book_id, anchor) 로 가리키고, anchor 는 원본의 id 라 갱신해도 유지된다.
CREATE TABLE IF NOT EXISTS public.exam_note_reads (
  user_id   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id   TEXT NOT NULL,
  anchor    TEXT NOT NULL,
  read_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, book_id, anchor)
);

-- 다른 기술사노트 표와 같이 서버(service_role)만 읽고 쓴다. 서버는 항상 로그인한 본인의 id 로만 다룬다.
ALTER TABLE public.exam_note_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.exam_note_reads FROM anon, authenticated;

DROP POLICY IF EXISTS "Verified users only" ON public.exam_note_reads;
CREATE POLICY "Verified users only" ON public.exam_note_reads AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.is_verified())) WITH CHECK ((SELECT public.is_verified()));
