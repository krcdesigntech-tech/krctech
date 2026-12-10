/**
 * 4급TEST 독학 학습 엔진 (순수 로직 — DB·네트워크 없음).
 *
 * 인지심리학 기반 5가지 검증 원리를 문제풀이에 반영한다:
 *   1) 간격 반복(Spaced Repetition): Leitner 5단계(즉시→1→3→7→14→30일)로 망각 시점에 재출제
 *   2) 메타인지 확신도 평가(CBM):
 *        - 정답 + 확신 → 단계 상승(장기 기억화)
 *        - 정답 + 애매 → 단계 유지·짧은 재확인(착각 방지)
 *        - 정답 + 찍음 → 1단계 고정(내일 다시 출제)
 *        - 오답 + 확신 → 0단계 + 과신 오답 경보(최우선 교정 대상)
 *   3) 교차 학습(Interleaving): 8개 과목을 번갈아 출제해 유사 조문 구별력 향상
 *   4) 취약 문항(Leech) 감지: 오답 2회 이상 문항 우선 복습
 *   5) 실전 모의고사(Stratified CBT): 과목별 문항 비율대로 실전 모의고사 구성
 */

import {
  LEITNER_INTERVAL_DAYS,
  type ChoiceKey,
  type ConfidenceLevel,
  type Exam4Progress,
  type Exam4Question,
  type ParsedExplanation,
} from './types'

const DAY_MS = 24 * 60 * 60 * 1000
const KST_OFFSET_MS = 9 * 60 * 60 * 1000

export interface ProgressUpdateInput {
  prev: Exam4Progress | null
  questionId: string
  examYear: number
  subjectId: string
  choice: ChoiceKey
  correct: ChoiceKey
  confidence: ConfidenceLevel
  now?: Date
}

export interface ComputedProgress {
  attempts: number
  correct_count: number
  wrong_count: number
  streak: number
  box: number
  last_choice: ChoiceKey
  last_correct: boolean
  last_confidence: ConfidenceLevel
  overconfident_wrong: boolean
  next_review_at: string
  intervalDays: number
  last_answered_at: string
}

/** 한 문항 풀이 결과를 바탕으로 Leitner 상자와 다음 복습 시각을 계산한다. */
export function computeNextProgress(input: ProgressUpdateInput): ComputedProgress {
  const now = input.now ?? new Date()
  const isCorrect = input.choice === input.correct
  const prevBox = Math.max(0, Math.min(5, input.prev?.box ?? 0))

  let nextBox: number
  let intervalDays: number
  let overconfidentWrong = false

  if (isCorrect) {
    if (input.confidence === 'sure') {
      nextBox = Math.min(5, Math.max(1, prevBox + 1))
      intervalDays = LEITNER_INTERVAL_DAYS[nextBox]
    } else if (input.confidence === 'unsure') {
      // 애매하게 맞힌 경우 단계를 올리지 않고 짧게 재확인
      nextBox = Math.max(1, Math.min(2, prevBox || 1))
      intervalDays = nextBox === 1 ? 1 : 3
    } else {
      // 찍어서 맞힌 문제는 운 좋게 맞힌 착각을 막기 위해 내일 다시 출제
      nextBox = 1
      intervalDays = 1
    }
  } else {
    nextBox = 0
    intervalDays = 0
    overconfidentWrong = input.confidence === 'sure'
  }

  const nextReviewAt = new Date(now.getTime() + intervalDays * DAY_MS).toISOString()

  return {
    attempts: (input.prev?.attempts ?? 0) + 1,
    correct_count: (input.prev?.correct_count ?? 0) + (isCorrect ? 1 : 0),
    wrong_count: (input.prev?.wrong_count ?? 0) + (isCorrect ? 0 : 1),
    streak: isCorrect ? (input.prev?.streak ?? 0) + 1 : 0,
    box: nextBox,
    last_choice: input.choice,
    last_correct: isCorrect,
    last_confidence: input.confidence,
    overconfident_wrong: overconfidentWrong,
    next_review_at: nextReviewAt,
    intervalDays,
    last_answered_at: now.toISOString(),
  }
}

/** 문항이 현재 복습 예정(Due)인지 판정한다. */
export function isReviewDue(progress: Exam4Progress | undefined, nowMs = Date.now()): boolean {
  if (!progress || progress.attempts === 0) return false
  if (progress.box === 0 || progress.last_correct === false) return true
  if (!progress.next_review_at) return false
  return new Date(progress.next_review_at).getTime() <= nowMs
}

/** 취약(Leech) 문항 여부: 누적 오답 2회 이상이며 아직 숙달(box >= 4) 전 */
export function isLeechQuestion(progress: Exam4Progress | undefined): boolean {
  if (!progress) return false
  return progress.wrong_count >= 2 && progress.box < 4
}

/**
 * 오늘의 스마트 복습 큐 생성:
 *   1순위: 과신 오답 (확신했는데 틀린 오개념)
 *   2순위: 취약 오답 (2회+ 틀리고 최근에도 오답/0단계)
 *   3순위: 복습 예정 시점이 도래한 문항 (낮은 상자·오래된 예정 순)
 *   4순위: 찍어서 맞힌 문항
 *   5순위: 아직 안 푼 신규 문항 (8개 과목을 번갈아 교차 배치)
 */
export function buildSmartReviewQueue(
  questions: Exam4Question[],
  progressMap: Map<string, Exam4Progress>,
  limit = 20,
  nowMs = Date.now()
): Exam4Question[] {
  const scoredDue: Array<{ q: Exam4Question; priority: number; tieBreak: number }> = []
  const unseenBySubject = new Map<string, Exam4Question[]>()

  for (const q of questions) {
    const p = progressMap.get(q.id)
    if (!p || p.attempts === 0) {
      const list = unseenBySubject.get(q.subject_id) ?? []
      list.push(q)
      unseenBySubject.set(q.subject_id, list)
      continue
    }

    const due = isReviewDue(p, nowMs)
    const luckyGuess = p.last_correct === true && p.last_confidence === 'guess' && p.box <= 1
    if (!due && !luckyGuess) continue

    let priority = 30
    if (p.overconfident_wrong) priority = 0
    else if (p.wrong_count >= 2 && p.last_correct === false) priority = 10
    else if (p.box === 0 || p.last_correct === false) priority = 20
    else if (due) priority = 30 + p.box
    else if (luckyGuess) priority = 40

    const dueTime = p.next_review_at ? new Date(p.next_review_at).getTime() : 0
    scoredDue.push({ q, priority, tieBreak: dueTime })
  }

  scoredDue.sort((a, b) => a.priority - b.priority || a.tieBreak - b.tieBreak)

  const picked: Exam4Question[] = scoredDue.slice(0, limit).map((x) => x.q)
  if (picked.length >= limit) return picked

  // 남은 자리는 과목별로 고르게 교차(Interleaving)해 신규 문항을 채운다.
  const subjectBuckets = Array.from(unseenBySubject.values())
  let cursor = 0
  while (picked.length < limit && subjectBuckets.some((b) => b.length > 0)) {
    const bucket = subjectBuckets[cursor % subjectBuckets.length]
    cursor++
    if (bucket.length === 0) continue
    const nextQ = bucket.shift()
    if (nextQ) picked.push(nextQ)
  }

  return picked
}

/** 교차(혼합) 학습 덱: 8개 과목을 섞어 맥락 전환·구별력 훈련 */
export function buildInterleavedDeck(
  questions: Exam4Question[],
  progressMap: Map<string, Exam4Progress>,
  limit = 24,
  rng: () => number = Math.random
): Exam4Question[] {
  const bySubject = new Map<string, Exam4Question[]>()
  for (const q of questions) {
    const list = bySubject.get(q.subject_id) ?? []
    list.push(q)
    bySubject.set(q.subject_id, list)
  }

  // 각 과목 안에서 미풀이/낮은 숙달 문항이 앞쪽에 오도록 가볍게 섞어 정렬
  const buckets = Array.from(bySubject.values()).map((arr) =>
    [...arr]
      .map((q) => {
        const p = progressMap.get(q.id)
        const tier = !p || p.attempts === 0 ? 1 : p.box <= 1 ? 0 : p.box <= 3 ? 2 : 3
        return { q, tier, r: rng() }
      })
      .sort((a, b) => a.tier - b.tier || a.r - b.r)
      .map((x) => x.q)
  )

  const result: Exam4Question[] = []
  let idx = 0
  while (result.length < limit && buckets.some((b) => b.length > 0)) {
    const b = buckets[idx % buckets.length]
    idx++
    if (b.length === 0) continue
    const q = b.shift()
    if (q) result.push(q)
  }
  return result
}

/** 실전 모의고사 덱: 전체 과목 문항 비율대로 층화 추출 */
export function buildMockExamDeck(
  questions: Exam4Question[],
  totalCount = 40,
  rng: () => number = Math.random
): Exam4Question[] {
  if (questions.length <= totalCount) return shuffleWith(questions, rng)

  const bySubject = new Map<string, Exam4Question[]>()
  for (const q of questions) {
    const list = bySubject.get(q.subject_id) ?? []
    list.push(q)
    bySubject.set(q.subject_id, list)
  }

  const totalPool = questions.length
  const entries = Array.from(bySubject.entries()).map(([subjectId, list]) => {
    const exact = (list.length / totalPool) * totalCount
    const base = Math.max(1, Math.floor(exact))
    return { subjectId, shuffled: shuffleWith(list, rng), take: Math.min(list.length, base), frac: exact - Math.floor(exact) }
  })

  let sum = entries.reduce((acc, e) => acc + e.take, 0)
  if (sum < totalCount) {
    const sorted = [...entries].sort((a, b) => b.frac - a.frac)
    for (const e of sorted) {
      if (sum >= totalCount) break
      if (e.take < e.shuffled.length) {
        e.take++
        sum++
      }
    }
  } else if (sum > totalCount) {
    const sorted = [...entries].sort((a, b) => a.frac - b.frac)
    for (const e of sorted) {
      if (sum <= totalCount) break
      if (e.take > 1) {
        e.take--
        sum--
      }
    }
  }

  const picked = entries.flatMap((e) => e.shuffled.slice(0, e.take))
  return shuffleWith(picked, rng).slice(0, totalCount)
}

export function shuffleWith<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * testpool 해설 원문을 읽기 쉬운 구조화 블록으로 파싱한다.
 * 관련 법령 / 정답 이유 / 오답 분석 / 【관련 조문 원문】 을 분리하되,
 * 형식이 다른 경우에도 원문 유실 없이 rawFallback 으로 안전하게 돌려준다.
 */
export function parseExplanation(raw: string): ParsedExplanation {
  const text = (raw ?? '').trim()
  if (!text) {
    return { lawRef: null, correctReason: null, wrongAnalysis: null, statuteText: null, rawFallback: null }
  }

  // 맨 앞의 "문제 [1] — 【정답】 d — 【해설】" 머리말 제거
  const cleaned = text.replace(/^문제\s*\[?\d+\]?\s*[—-]\s*【정답】[^【\n]*【해설】\s*/, '').trim()

  const statuteSplit = cleaned.split(/\n*【관련\s*조문\s*원문】\s*\n?/)
  const mainBody = statuteSplit[0]?.trim() ?? ''
  const statuteText = statuteSplit.length > 1 ? statuteSplit.slice(1).join('\n').trim() || null : null

  const lawMatch = mainBody.match(/(?:^|\n)\s*[-•]?\s*관련\s*법령\s*:\s*([^\n]+)/)
  const reasonMatch = mainBody.match(
    /(?:^|\n)\s*[-•]?\s*정답\s*이유\s*:\s*([\s\S]*?)(?=(?:\n\s*[-•]?\s*오답\s*분석\s*:)|$)/
  )
  const wrongMatch = mainBody.match(/(?:^|\n)\s*[-•]?\s*오답\s*분석\s*:\s*([\s\S]*)$/)

  const lawRef = lawMatch?.[1]?.trim() || null
  const correctReason = reasonMatch?.[1]?.trim() || null
  const wrongAnalysis = wrongMatch?.[1]?.trim() || null

  if (!lawRef && !correctReason && !wrongAnalysis) {
    return { lawRef: null, correctReason: null, wrongAnalysis: null, statuteText, rawFallback: mainBody || text }
  }

  return { lawRef, correctReason, wrongAnalysis, statuteText, rawFallback: null }
}

/** KST(UTC+9) 기준 YYYY-MM-DD 날짜 문자열 */
export function toKstDateKey(isoOrDate: string | Date): string {
  const ms = typeof isoOrDate === 'string' ? new Date(isoOrDate).getTime() : isoOrDate.getTime()
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10)
}

/**
 * KST 날짜별 학습 기록으로 연속 학습일(streak)과 최근 14일 활동 배열을 계산한다.
 */
export function computeStudyActivity(
  timestamps: string[],
  now: Date = new Date(),
  days = 14
): { streakDays: number; studiedToday: boolean; daily: Array<{ date: string; count: number }> } {
  const countByDay = new Map<string, number>()
  for (const ts of timestamps) {
    const key = toKstDateKey(ts)
    countByDay.set(key, (countByDay.get(key) ?? 0) + 1)
  }

  const todayKey = toKstDateKey(now)
  const studiedToday = (countByDay.get(todayKey) ?? 0) > 0

  // 연속 학습일 계산: 오늘 풀었으면 오늘부터, 아직 안 풀었으면 어제부터 이어진 기록을 계산
  let streakDays = 0
  let cursorMs = now.getTime() - (studiedToday ? 0 : DAY_MS)
  for (let i = 0; i < 365; i++) {
    const k = toKstDateKey(new Date(cursorMs))
    if ((countByDay.get(k) ?? 0) > 0) {
      streakDays++
      cursorMs -= DAY_MS
    } else {
      break
    }
  }

  const daily: Array<{ date: string; count: number }> = []
  for (let i = days - 1; i >= 0; i--) {
    const d = toKstDateKey(new Date(now.getTime() - i * DAY_MS))
    daily.push({ date: d, count: countByDay.get(d) ?? 0 })
  }

  return { streakDays, studiedToday, daily }
}
