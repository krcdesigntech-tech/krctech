-- 4급TEST (한국농어촌공사 4급 승진시험 사전공개문제 은행 + 계정별 체계적 학습/간격반복 기록)
--
-- 1) exam4_questions: 2025·2026년 8과목 사전공개문제 원문·선지·정답·해설·법령 URL
-- 2) exam4_user_progress: 계정별 문항 풀이 기록, Leitner 5단계 간격반복(box, next_review_at),
--    메타인지 확신도(sure/unsure/guess), 과신 오답 플래그, 오답 원인 태그, 한줄 메모, 북마크
-- 3) exam4_study_sessions: 계정별 학습·모의고사 완료 세션 기록 (연속 학습일·점수 추이)

CREATE TABLE IF NOT EXISTS public.exam4_questions (
  id             TEXT PRIMARY KEY,
  exam_year      INTEGER NOT NULL CHECK (exam_year IN (2025, 2026)),
  subject_id     TEXT NOT NULL,
  subject_name   TEXT NOT NULL,
  subject_order  SMALLINT NOT NULL DEFAULT 1,
  question_num   INTEGER NOT NULL,
  question       TEXT NOT NULL,
  choice_a       TEXT NOT NULL,
  choice_b       TEXT NOT NULL,
  choice_c       TEXT NOT NULL,
  choice_d       TEXT NOT NULL,
  correct        CHAR(1) NOT NULL CHECK (correct IN ('a', 'b', 'c', 'd')),
  explanation    TEXT NOT NULL DEFAULT '',
  law_url        TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exam4_questions_year_subject
  ON public.exam4_questions (exam_year, subject_order, subject_id, question_num);

ALTER TABLE public.exam4_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Verified users can read exam4_questions" ON public.exam4_questions;
CREATE POLICY "Verified users can read exam4_questions"
  ON public.exam4_questions
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND (p.access_status = 'verified' OR p.role = 'admin')
    )
  );

-- 계정별 문항 학습 상태 (간격반복 + 확신도 메타인지 + 오답노트 + 북마크)
CREATE TABLE IF NOT EXISTS public.exam4_user_progress (
  user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_id         TEXT NOT NULL REFERENCES public.exam4_questions(id) ON DELETE CASCADE,
  exam_year           INTEGER NOT NULL,
  subject_id          TEXT NOT NULL,
  attempts            INTEGER NOT NULL DEFAULT 0,
  correct_count       INTEGER NOT NULL DEFAULT 0,
  wrong_count         INTEGER NOT NULL DEFAULT 0,
  streak              INTEGER NOT NULL DEFAULT 0,
  box                 SMALLINT NOT NULL DEFAULT 0 CHECK (box BETWEEN 0 AND 5),
  last_choice         CHAR(1) CHECK (last_choice IN ('a', 'b', 'c', 'd')),
  last_correct        BOOLEAN,
  last_confidence     TEXT CHECK (last_confidence IN ('sure', 'unsure', 'guess')),
  overconfident_wrong BOOLEAN NOT NULL DEFAULT FALSE,
  wrong_reason        TEXT CHECK (wrong_reason IN ('concept', 'trap', 'memory', 'mistake')),
  note                TEXT NOT NULL DEFAULT '',
  bookmarked          BOOLEAN NOT NULL DEFAULT FALSE,
  next_review_at      TIMESTAMPTZ,
  last_answered_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_exam4_progress_user_year
  ON public.exam4_user_progress (user_id, exam_year, subject_id);

CREATE INDEX IF NOT EXISTS idx_exam4_progress_user_review
  ON public.exam4_user_progress (user_id, exam_year, next_review_at);

ALTER TABLE public.exam4_user_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own exam4_user_progress" ON public.exam4_user_progress;
CREATE POLICY "Users manage own exam4_user_progress"
  ON public.exam4_user_progress
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 계정별 학습·모의고사 세션 기록 (연속 학습일, 일별 풀이량, 모의고사 점수 추이)
CREATE TABLE IF NOT EXISTS public.exam4_study_sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mode          TEXT NOT NULL CHECK (mode IN ('smart_review', 'subject', 'wrong', 'bookmark', 'interleaved', 'mock')),
  exam_year     INTEGER NOT NULL,
  subject_id    TEXT,
  total_count   INTEGER NOT NULL CHECK (total_count >= 0),
  correct_count INTEGER NOT NULL CHECK (correct_count >= 0),
  duration_sec  INTEGER NOT NULL DEFAULT 0 CHECK (duration_sec >= 0),
  completed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exam4_sessions_user_time
  ON public.exam4_study_sessions (user_id, completed_at DESC);

ALTER TABLE public.exam4_study_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own exam4_study_sessions" ON public.exam4_study_sessions;
CREATE POLICY "Users manage own exam4_study_sessions"
  ON public.exam4_study_sessions
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
