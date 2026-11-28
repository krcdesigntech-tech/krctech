-- 농업기반시설 시설제원 (공공데이터포털 「한국농어촌공사_농업기반시설 시설제원 (공사관리 시설)」)
--
-- 원본: 조사설계실무요령 대시보드의 data/fac.js (원본 대시보드가 공공데이터를 묶은 파일)
--       → scripts/ingest-guidelines.mjs --only facilities
-- 제원 항목은 종류마다 달라 facilities.specs(JSONB)에 {항목명: {v, u, suspect}} 로 넣고,
-- 항목 정의(이름·단위·순서)는 facility_types.columns 에 둔다.
-- 원본에서 사라진 시설은 지우지 않고 retired_at 을 찍는다.
--
-- 선행: 00026 (reference_sync_state, pg_trgm)
-- 적용: supabase db query --linked -f supabase/migrations/00027_create_facilities.sql

-- ── 1) 시설 종류 ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.facility_types (
  key                TEXT PRIMARY KEY,           -- 저수지, 양배수장, 취입보, 방조제, 관정, 집수암거
  label              TEXT NOT NULL,
  columns            JSONB NOT NULL,             -- [["유역면적","ha"], …]
  guide_section_ids  TEXT[] NOT NULL DEFAULT '{}', -- 관련 실무요령 절
  data_date          DATE,                       -- 자료 기준일
  sort_order         INT NOT NULL DEFAULT 0,
  facility_count     INT NOT NULL DEFAULT 0,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 2) 시설 ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.facilities (
  code            TEXT PRIMARY KEY,              -- 시설코드
  type_key        TEXT NOT NULL REFERENCES public.facility_types(key) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  addr            TEXT,
  sido            TEXT,
  sgg             TEXT,
  completed_year  TEXT,                          -- 준공년도(원본 글자 그대로: '1958', '미상')
  source_kind     TEXT,                          -- 주수원 / 보조수원 / 부속시설
  sub_kind        TEXT,                          -- 양수 / 배수 / 양배수 (양배수장)
  branch          TEXT,                          -- 관리 지사
  tel             TEXT,
  specs           JSONB NOT NULL DEFAULT '{}'::jsonb,
  retired_at      TIMESTAMPTZ,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_facilities_type_region
  ON public.facilities (type_key, sido, sgg) WHERE retired_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_facilities_name_trgm
  ON public.facilities USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_facilities_addr_trgm
  ON public.facilities USING gin (addr gin_trgm_ops);

-- ── 3) 전국 현황 (통계연보) ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.facility_stats (
  type_label     TEXT PRIMARY KEY,               -- 저수지, 양(배)수장 …
  total          INT NOT NULL,
  krc_managed    INT NOT NULL,                   -- 공사 관리
  local_managed  INT NOT NULL,                   -- 지자체 관리
  sort_order     INT NOT NULL DEFAULT 0,
  source         TEXT,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 4) RLS ───────────────────────────────────────────────────────────────
ALTER TABLE public.facility_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facilities     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facility_stats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "facility_types readable" ON public.facility_types;
CREATE POLICY "facility_types readable" ON public.facility_types
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "facilities readable" ON public.facilities;
CREATE POLICY "facilities readable" ON public.facilities
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "facility_stats readable" ON public.facility_stats;
CREATE POLICY "facility_stats readable" ON public.facility_stats
  FOR SELECT TO authenticated USING (true);
