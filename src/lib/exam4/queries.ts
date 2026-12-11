/**
 * 3급TEST 서버 조회·저장 (서버 전용).
 *
 * 문제 원문(exam4_questions)은 정적 데이터이므로 unstable_cache 로 캐싱해
 * 탭 전환·연도 변경 시 DB 왕복을 최소화한다.
 * 계정별 학습 기록(exam4_user_progress, exam4_study_sessions)은 항상 현재 사용자 것만 읽고 쓴다.
 */
import { unstable_cache } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { computeNextProgress } from './scheduler'
import type {
  ChoiceKey,
  ConfidenceLevel,
  Exam4Progress,
  Exam4Question,
  Exam4Session,
  ExamYear,
  StudyMode,
  WrongReason,
} from './types'

const QUESTION_COLS =
  'id, exam_year, subject_id, subject_name, subject_order, question_num, question, choice_a, choice_b, choice_c, choice_d, correct, explanation, law_url'

const PROGRESS_COLS =
  'question_id, exam_year, subject_id, attempts, correct_count, wrong_count, streak, box, last_choice, last_correct, last_confidence, overconfident_wrong, wrong_reason, note, bookmarked, next_review_at, last_answered_at'

/** 연도별 전체 문항 목록 (서버 캐시 1시간) */
export const getExam4QuestionsByYear = unstable_cache(
  async (year: ExamYear): Promise<Exam4Question[]> => {
    const db = createAdminClient()
    const { data, error } = await db
      .from('exam4_questions')
      .select(QUESTION_COLS)
      .eq('exam_year', year)
      .order('subject_order', { ascending: true })
      .order('question_num', { ascending: true })
      .limit(1000)

    if (error) throw new Error(error.message)
    return (data ?? []) as Exam4Question[]
  },
  ['exam4-questions-by-year'],
  { revalidate: 3600 }
)

/** 특정 문항 1건 조회 (정답 검증용) */
export async function getExam4QuestionById(questionId: string): Promise<Exam4Question | null> {
  const db = createAdminClient()
  const { data, error } = await db
    .from('exam4_questions')
    .select(QUESTION_COLS)
    .eq('id', questionId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return (data as Exam4Question | null) ?? null
}

/** 사용자의 특정 연도 학습 진행 목록 */
export async function listUserExam4Progress(userId: string, year?: ExamYear): Promise<Exam4Progress[]> {
  const db = createAdminClient()
  let q = db.from('exam4_user_progress').select(PROGRESS_COLS).eq('user_id', userId).limit(2000)
  if (year) q = q.eq('exam_year', year)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return (data ?? []) as Exam4Progress[]
}

/** 사용자의 최근 학습·모의고사 세션 목록 (연속일수 및 모의고사 추이용) */
export async function listUserExam4Sessions(userId: string, limit = 60): Promise<Exam4Session[]> {
  const db = createAdminClient()
  const { data, error } = await db
    .from('exam4_study_sessions')
    .select('id, mode, exam_year, subject_id, total_count, correct_count, duration_sec, completed_at')
    .eq('user_id', userId)
    .order('completed_at', { ascending: false })
    .limit(limit)
  if (error) throw new Error(error.message)
  return (data ?? []) as Exam4Session[]
}

/** 문항 풀이 제출 → 간격반복(Leitner + CBM) 계산 후 저장 */
export async function recordExam4Attempt(params: {
  userId: string
  questionId: string
  choice: ChoiceKey
  confidence: ConfidenceLevel
}): Promise<{ progress: Exam4Progress; isCorrect: boolean; intervalDays: number }> {
  const question = await getExam4QuestionById(params.questionId)
  if (!question) throw new Error('문항을 찾을 수 없습니다.')

  const db = createAdminClient()
  const { data: existing } = await db
    .from('exam4_user_progress')
    .select(PROGRESS_COLS)
    .eq('user_id', params.userId)
    .eq('question_id', params.questionId)
    .maybeSingle()

  const prev = (existing as Exam4Progress | null) ?? null
  const computed = computeNextProgress({
    prev,
    questionId: question.id,
    examYear: question.exam_year,
    subjectId: question.subject_id,
    choice: params.choice,
    correct: question.correct,
    confidence: params.confidence,
  })

  const row = {
    user_id: params.userId,
    question_id: question.id,
    exam_year: question.exam_year,
    subject_id: question.subject_id,
    attempts: computed.attempts,
    correct_count: computed.correct_count,
    wrong_count: computed.wrong_count,
    streak: computed.streak,
    box: computed.box,
    last_choice: computed.last_choice,
    last_correct: computed.last_correct,
    last_confidence: computed.last_confidence,
    overconfident_wrong: computed.overconfident_wrong,
    wrong_reason: computed.last_correct ? prev?.wrong_reason ?? null : prev?.wrong_reason ?? null,
    note: prev?.note ?? '',
    bookmarked: prev?.bookmarked ?? false,
    next_review_at: computed.next_review_at,
    last_answered_at: computed.last_answered_at,
    updated_at: computed.last_answered_at,
  }

  const { data: saved, error } = await db
    .from('exam4_user_progress')
    .upsert(row, { onConflict: 'user_id,question_id' })
    .select(PROGRESS_COLS)
    .single()

  if (error) throw new Error(error.message)
  return {
    progress: saved as Exam4Progress,
    isCorrect: computed.last_correct,
    intervalDays: computed.intervalDays,
  }
}

/** 북마크 · 오답 원인 · 내 한줄 메모 갱신 */
export async function updateExam4ProgressMeta(params: {
  userId: string
  questionId: string
  bookmarked?: boolean
  wrongReason?: WrongReason | null
  note?: string
}): Promise<Exam4Progress> {
  const question = await getExam4QuestionById(params.questionId)
  if (!question) throw new Error('문항을 찾을 수 없습니다.')

  const db = createAdminClient()
  const { data: existing } = await db
    .from('exam4_user_progress')
    .select(PROGRESS_COLS)
    .eq('user_id', params.userId)
    .eq('question_id', params.questionId)
    .maybeSingle()

  const prev = (existing as Exam4Progress | null) ?? null
  const now = new Date().toISOString()

  const row = {
    user_id: params.userId,
    question_id: question.id,
    exam_year: question.exam_year,
    subject_id: question.subject_id,
    attempts: prev?.attempts ?? 0,
    correct_count: prev?.correct_count ?? 0,
    wrong_count: prev?.wrong_count ?? 0,
    streak: prev?.streak ?? 0,
    box: prev?.box ?? 0,
    last_choice: prev?.last_choice ?? null,
    last_correct: prev?.last_correct ?? null,
    last_confidence: prev?.last_confidence ?? null,
    overconfident_wrong: prev?.overconfident_wrong ?? false,
    wrong_reason: params.wrongReason !== undefined ? params.wrongReason : prev?.wrong_reason ?? null,
    note: params.note !== undefined ? params.note : prev?.note ?? '',
    bookmarked: params.bookmarked !== undefined ? params.bookmarked : prev?.bookmarked ?? false,
    next_review_at: prev?.next_review_at ?? null,
    last_answered_at: prev?.last_answered_at ?? now,
    updated_at: now,
  }

  const { data: saved, error } = await db
    .from('exam4_user_progress')
    .upsert(row, { onConflict: 'user_id,question_id' })
    .select(PROGRESS_COLS)
    .single()

  if (error) throw new Error(error.message)
  return saved as Exam4Progress
}

/** 학습·모의고사 완료 세션 저장 */
export async function recordExam4Session(params: {
  userId: string
  mode: StudyMode
  examYear: ExamYear
  subjectId: string | null
  totalCount: number
  correctCount: number
  durationSec: number
}): Promise<Exam4Session> {
  const db = createAdminClient()
  const { data, error } = await db
    .from('exam4_study_sessions')
    .insert({
      user_id: params.userId,
      mode: params.mode,
      exam_year: params.examYear,
      subject_id: params.subjectId,
      total_count: params.totalCount,
      correct_count: params.correctCount,
      duration_sec: params.durationSec,
    })
    .select('id, mode, exam_year, subject_id, total_count, correct_count, duration_sec, completed_at')
    .single()

  if (error) throw new Error(error.message)
  return data as Exam4Session
}

/** 특정 연도(또는 특정 과목) 학습 기록 초기화 */
export async function resetUserExam4Progress(
  userId: string,
  year: ExamYear,
  subjectId?: string
): Promise<void> {
  const db = createAdminClient()
  let q = db.from('exam4_user_progress').delete().eq('user_id', userId).eq('exam_year', year)
  if (subjectId) q = q.eq('subject_id', subjectId)
  const { error } = await q
  if (error) throw new Error(error.message)
}
