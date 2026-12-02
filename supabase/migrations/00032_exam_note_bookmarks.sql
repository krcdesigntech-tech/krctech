-- 기술사노트 다시 볼 문제(북마크) 표시 (계정별)
--
-- exam_note_reads 와 동일하게 외래키를 두지 않는다(책 재가져오기 시 유지되도록).
CREATE TABLE IF NOT EXISTS public.exam_note_bookmarks (
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id    TEXT NOT NULL,
  anchor     TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, book_id, anchor)
);

ALTER TABLE public.exam_note_bookmarks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.exam_note_bookmarks FROM anon, authenticated;

DROP POLICY IF EXISTS "Verified users only" ON public.exam_note_bookmarks;
CREATE POLICY "Verified users only" ON public.exam_note_bookmarks AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.is_verified())) WITH CHECK ((SELECT public.is_verified()));
