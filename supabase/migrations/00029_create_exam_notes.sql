-- 기술사노트 (기술사 강의노트를 장·문제 단위로 담는다)
--
-- 원본은 `기술사 학습노트/*.html` 이고 scripts/import-exam-notes.mjs 로 넣는다.
-- 그림은 Storage 의 비공개 버킷 `exam-notes` 에 `{book_id}/{파일}` 로 둔다.
-- 화면과 AI 질문은 모두 서버(service_role)를 거쳐 읽는다. 로그인 사용자가 DB 를 직접
-- 조회해 통째로 내려받지 못하도록 허용 정책을 두지 않는다.

CREATE TABLE IF NOT EXISTS public.exam_note_books (
  id             TEXT PRIMARY KEY,               -- 'nong' | 'water'
  title          TEXT NOT NULL,
  short_title    TEXT NOT NULL,
  ord            INT NOT NULL DEFAULT 0,
  lecture_count  INT NOT NULL DEFAULT 0,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.exam_note_chapters (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id   TEXT NOT NULL REFERENCES public.exam_note_books(id) ON DELETE CASCADE,
  num       INT NOT NULL,                        -- 책 안에서의 차례(1부터)
  key       TEXT NOT NULL,                       -- 원본의 장 표시: '1', '부록A'
  title     TEXT NOT NULL,
  UNIQUE (book_id, num)
);

CREATE TABLE IF NOT EXISTS public.exam_note_lectures (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id      TEXT NOT NULL REFERENCES public.exam_note_books(id) ON DELETE CASCADE,
  chapter_num  INT NOT NULL,
  ord          INT NOT NULL,                     -- 책 전체에서의 차례(이전·다음 이동용)
  anchor       TEXT NOT NULL,                    -- 원본의 id: 'q-1-1', 'lec-01-01'
  label        TEXT NOT NULL DEFAULT '',         -- '문제 1', '01-01'
  title        TEXT NOT NULL,
  stars        INT NOT NULL DEFAULT 0,           -- 빈출 표시(★ 개수)
  exam_refs    TEXT,                             -- 기출 회차
  html         TEXT NOT NULL,                    -- 정리된 본문(허용한 태그만)
  plain        TEXT NOT NULL,                    -- 검색·AI 근거용 글
  UNIQUE (book_id, anchor),
  UNIQUE (book_id, ord)
);
CREATE INDEX IF NOT EXISTS idx_exam_note_lectures_chapter
  ON public.exam_note_lectures (book_id, chapter_num, ord);

ALTER TABLE public.exam_note_books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_note_chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_note_lectures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.exam_note_books, public.exam_note_chapters, public.exam_note_lectures
  FROM anon, authenticated;

-- 다른 테이블과 같은 제한 정책(00028). 나중에 허용 정책이 생겨도 본인확인 전 계정은 막힌다.
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['exam_note_books', 'exam_note_chapters', 'exam_note_lectures'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Verified users only" ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY "Verified users only" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      || 'USING ((SELECT public.is_verified())) WITH CHECK ((SELECT public.is_verified()))',
      t
    );
  END LOOP;
END $$;

-- 그림 버킷(비공개). 서버가 로그인을 확인한 뒤 내려준다.
INSERT INTO storage.buckets (id, name, public)
VALUES ('exam-notes', 'exam-notes', FALSE)
ON CONFLICT (id) DO UPDATE SET public = FALSE;
