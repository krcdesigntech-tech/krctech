-- 조사설계실무요령 (한국농어촌공사, 7개 편)
--
-- 원본: 조사설계실무요령 대시보드(GitHub Pages)의 data/data.js · data/glossary.js
--       → scripts/ingest-guidelines.mjs 가 받아 넣는다(원본을 고치지 않는 단방향 동기화).
-- 절 id 는 원본 주소와 같은 형태('1-4.2.1')를 그대로 기본 키로 쓴다.
-- 공용 자료: 로그인 사용자 읽기, 쓰기는 service role(가져오기 스크립트)만.
--
-- 적용: supabase db query --linked -f supabase/migrations/00026_create_guidelines.sql
--       (db push 금지 — 00016 이 법령 코퍼스를 비운다)

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ── 1) 편 ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.guideline_volumes (
  id            INT PRIMARY KEY,                 -- 1~7
  name          TEXT NOT NULL,                   -- 농어촌용수, 배수개선 …
  edition_year  INT,
  pdf_pages     INT,
  page_w        INT,                             -- 원문 쪽 그림 크기(px)
  page_h        INT,
  section_count INT NOT NULL DEFAULT 0,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 2) 절 ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.guideline_sections (
  id              TEXT PRIMARY KEY,              -- '1-4.2.1', '1-ch1'
  volume_id       INT NOT NULL REFERENCES public.guideline_volumes(id) ON DELETE CASCADE,
  sort_order      INT NOT NULL,                  -- 편 안의 순서(0부터)
  num             TEXT NOT NULL,                 -- '제1장', '4.2.1'
  level           INT NOT NULL,                  -- 1=장, 2=절, 3=…
  chapter         TEXT,                          -- 장 번호('1') 또는 'ref'(참고문헌)·'app'(부록)
  title           TEXT NOT NULL,
  print_page      INT,                           -- 책에 찍힌 쪽
  pdf_page        INT,                           -- PDF(원문 쪽 그림) 쪽
  pdf_approx      BOOLEAN NOT NULL DEFAULT FALSE,
  page_between    INT[],                         -- 쪽이 불확실할 때 [시작, 끝]
  pdf_blocks      JSONB,                         -- 블록 번호 → PDF 쪽
  blocks          JSONB NOT NULL DEFAULT '[]'::jsonb,
  table_index     JSONB NOT NULL DEFAULT '[]'::jsonb,  -- [{bi, caption, rows, cols}] 표 모음용
  plain_text      TEXT NOT NULL DEFAULT '',      -- 문단 + 표 셀 + 그림 글자(검색용)
  content_hash    TEXT NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (volume_id, sort_order)
);

CREATE INDEX IF NOT EXISTS idx_guideline_sections_title_trgm
  ON public.guideline_sections USING gin (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_guideline_sections_text_trgm
  ON public.guideline_sections USING gin (plain_text gin_trgm_ops);

-- ── 3) 용어 ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.guideline_terms (
  term        TEXT PRIMARY KEY,
  alt         TEXT,                              -- 한자 등 다른 표기
  defs        JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{d, id(절), bi(블록)}]
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 4) 동기화 상태 (실무요령·시설정보 공용) ─────────────────────────────
CREATE TABLE IF NOT EXISTS public.reference_sync_state (
  source      TEXT PRIMARY KEY,                  -- 'guidelines' | 'facilities'
  version     TEXT,                              -- 원본 파일의 ?v= 해시
  origin_url  TEXT,
  stats       JSONB NOT NULL DEFAULT '{}'::jsonb,
  synced_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 5) RLS ───────────────────────────────────────────────────────────────
ALTER TABLE public.guideline_volumes    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guideline_sections   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guideline_terms      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reference_sync_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "guideline_volumes readable" ON public.guideline_volumes;
CREATE POLICY "guideline_volumes readable" ON public.guideline_volumes
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "guideline_sections readable" ON public.guideline_sections;
CREATE POLICY "guideline_sections readable" ON public.guideline_sections
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "guideline_terms readable" ON public.guideline_terms;
CREATE POLICY "guideline_terms readable" ON public.guideline_terms
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "reference_sync_state readable" ON public.reference_sync_state;
CREATE POLICY "reference_sync_state readable" ON public.reference_sync_state
  FOR SELECT TO authenticated USING (true);
