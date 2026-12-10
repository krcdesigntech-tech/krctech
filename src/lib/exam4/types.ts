export type ExamYear = 2025 | 2026
export type ChoiceKey = 'a' | 'b' | 'c' | 'd'
export type ConfidenceLevel = 'sure' | 'unsure' | 'guess'
export type WrongReason = 'concept' | 'trap' | 'memory' | 'mistake'
export type StudyMode = 'smart_review' | 'subject' | 'wrong' | 'bookmark' | 'interleaved' | 'mock'

export interface SubjectMeta {
  id: string
  name: string
  shortName: string
  order: number
}

export const EXAM4_SUBJECTS: readonly SubjectMeta[] = [
  { id: 'nongchon', name: '농어촌정비법', shortName: '농어촌정비법', order: 1 },
  { id: 'gongun', name: '공공기관운영법', shortName: '공운법', order: 2 },
  { id: 'gongsa', name: '한국농어촌공사법', shortName: '공사법', order: 3 },
  { id: 'jikje', name: '직제규정', shortName: '직제규정', order: 4 },
  { id: 'chwip', name: '취업규칙', shortName: '취업규칙', order: 5 },
  { id: 'insa', name: '인사규정', shortName: '인사규정', order: 6 },
  { id: 'haengdong', name: '행동강령', shortName: '행동강령', order: 7 },
  { id: 'hoegye', name: '회계기준', shortName: '회계기준', order: 8 },
] as const

export const CHOICE_LABELS: Record<ChoiceKey, string> = {
  a: '①',
  b: '②',
  c: '③',
  d: '④',
}

export const CONFIDENCE_META: Record<
  ConfidenceLevel,
  { label: string; shortLabel: string; hint: string }
> = {
  sure: { label: '확신', shortLabel: '확신', hint: '근거를 알고 선택한 답' },
  unsure: { label: '애매', shortLabel: '애매', hint: '2개 선지 사이에서 고민됨' },
  guess: { label: '찍음', shortLabel: '찍음', hint: '감으로 선택(맞혀도 내일 재복습)' },
}

export const WRONG_REASON_META: Record<WrongReason, { label: string; desc: string }> = {
  concept: { label: '개념 혼동', desc: '법령·규정 원리나 구분이 헷갈림' },
  trap: { label: '선지 함정', desc: '주어·위임형식·단서 조항을 놓침' },
  memory: { label: '조문·수치 암기', desc: '기간·비율·절차 숫자 암기 부족' },
  mistake: { label: '단순 실수', desc: '옳은 것/옳지 않은 것 등 문제 오독' },
}

/** Leitner 5단계 간격반복(일 단위): 0=즉시복습, 1=1일, 2=3일, 3=7일, 4=14일, 5=30일(숙달) */
export const LEITNER_INTERVAL_DAYS = [0, 1, 3, 7, 14, 30] as const

export const LEITNER_BOX_LABELS = [
  '즉시 복습',
  '1단계 (1일)',
  '2단계 (3일)',
  '3단계 (7일)',
  '4단계 (14일)',
  '완전 숙달 (30일)',
] as const

export interface Exam4Question {
  id: string
  exam_year: ExamYear
  subject_id: string
  subject_name: string
  subject_order: number
  question_num: number
  question: string
  choice_a: string
  choice_b: string
  choice_c: string
  choice_d: string
  correct: ChoiceKey
  explanation: string
  law_url: string | null
}

export interface Exam4Progress {
  question_id: string
  exam_year: number
  subject_id: string
  attempts: number
  correct_count: number
  wrong_count: number
  streak: number
  box: number
  last_choice: ChoiceKey | null
  last_correct: boolean | null
  last_confidence: ConfidenceLevel | null
  overconfident_wrong: boolean
  wrong_reason: WrongReason | null
  note: string
  bookmarked: boolean
  next_review_at: string | null
  last_answered_at: string
}

export interface Exam4Session {
  id: string
  mode: StudyMode
  exam_year: number
  subject_id: string | null
  total_count: number
  correct_count: number
  duration_sec: number
  completed_at: string
}

export interface ParsedExplanation {
  lawRef: string | null
  correctReason: string | null
  wrongAnalysis: string | null
  statuteText: string | null
  rawFallback: string | null
}
