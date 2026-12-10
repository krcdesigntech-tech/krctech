import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildInterleavedDeck,
  buildMockExamDeck,
  buildSmartReviewQueue,
  computeNextProgress,
  computeStudyActivity,
  parseExplanation,
} from './scheduler'
import type { Exam4Progress, Exam4Question } from './types'

const NOW = new Date('2026-12-10T02:00:00.000Z') // KST 2026-12-10 11:00

function makeQ(id: string, subjectId: string, num = 1): Exam4Question {
  return {
    id,
    exam_year: 2026,
    subject_id: subjectId,
    subject_name: subjectId,
    subject_order: 1,
    question_num: num,
    question: `문제 ${id}`,
    choice_a: '가',
    choice_b: '나',
    choice_c: '다',
    choice_d: '라',
    correct: 'a',
    explanation: '',
    law_url: null,
  }
}

test('computeNextProgress: 확신+정답은 Leitner 상자를 올리고 간격을 늘린다', () => {
  const first = computeNextProgress({
    prev: null,
    questionId: 'q1',
    examYear: 2026,
    subjectId: 'nongchon',
    choice: 'a',
    correct: 'a',
    confidence: 'sure',
    now: NOW,
  })
  assert.equal(first.box, 1)
  assert.equal(first.intervalDays, 1)
  assert.equal(first.overconfident_wrong, false)

  const second = computeNextProgress({
    prev: {
      ...first,
      question_id: 'q1',
      exam_year: 2026,
      subject_id: 'nongchon',
      wrong_reason: null,
      note: '',
      bookmarked: false,
    },
    questionId: 'q1',
    examYear: 2026,
    subjectId: 'nongchon',
    choice: 'a',
    correct: 'a',
    confidence: 'sure',
    now: NOW,
  })
  assert.equal(second.box, 2)
  assert.equal(second.intervalDays, 3)
  assert.equal(second.streak, 2)
})

test('computeNextProgress: 찍어서 맞힌 문제는 box 1(내일 재복습)으로 고정된다', () => {
  const res = computeNextProgress({
    prev: {
      question_id: 'q1',
      exam_year: 2026,
      subject_id: 'nongchon',
      attempts: 3,
      correct_count: 3,
      wrong_count: 0,
      streak: 3,
      box: 3,
      last_choice: 'a',
      last_correct: true,
      last_confidence: 'sure',
      overconfident_wrong: false,
      wrong_reason: null,
      note: '',
      bookmarked: false,
      next_review_at: NOW.toISOString(),
      last_answered_at: NOW.toISOString(),
    },
    questionId: 'q1',
    examYear: 2026,
    subjectId: 'nongchon',
    choice: 'a',
    correct: 'a',
    confidence: 'guess',
    now: NOW,
  })
  assert.equal(res.box, 1)
  assert.equal(res.intervalDays, 1)
})

test('computeNextProgress: 확신했는데 틀리면 box 0 + 과신 오답 경보가 켜진다', () => {
  const res = computeNextProgress({
    prev: null,
    questionId: 'q1',
    examYear: 2026,
    subjectId: 'nongchon',
    choice: 'b',
    correct: 'a',
    confidence: 'sure',
    now: NOW,
  })
  assert.equal(res.box, 0)
  assert.equal(res.intervalDays, 0)
  assert.equal(res.overconfident_wrong, true)
  assert.equal(res.wrong_count, 1)
})

test('buildSmartReviewQueue: 과신 오답 → 취약 오답 → 일반 복습 → 신규 교차 순으로 배치한다', () => {
  const qs = [
    makeQ('new-1', 'nongchon', 1),
    makeQ('due-1', 'gongun', 1),
    makeQ('leech-1', 'gongsa', 1),
    makeQ('overconf-1', 'insa', 1),
    makeQ('new-2', 'gongun', 2),
  ]
  const past = new Date(NOW.getTime() - 3600_000).toISOString()
  const map = new Map<string, Exam4Progress>([
    [
      'due-1',
      {
        question_id: 'due-1',
        exam_year: 2026,
        subject_id: 'gongun',
        attempts: 1,
        correct_count: 1,
        wrong_count: 0,
        streak: 1,
        box: 1,
        last_choice: 'a',
        last_correct: true,
        last_confidence: 'sure',
        overconfident_wrong: false,
        wrong_reason: null,
        note: '',
        bookmarked: false,
        next_review_at: past,
        last_answered_at: past,
      },
    ],
    [
      'leech-1',
      {
        question_id: 'leech-1',
        exam_year: 2026,
        subject_id: 'gongsa',
        attempts: 2,
        correct_count: 0,
        wrong_count: 2,
        streak: 0,
        box: 0,
        last_choice: 'b',
        last_correct: false,
        last_confidence: 'unsure',
        overconfident_wrong: false,
        wrong_reason: 'concept',
        note: '',
        bookmarked: false,
        next_review_at: past,
        last_answered_at: past,
      },
    ],
    [
      'overconf-1',
      {
        question_id: 'overconf-1',
        exam_year: 2026,
        subject_id: 'insa',
        attempts: 1,
        correct_count: 0,
        wrong_count: 1,
        streak: 0,
        box: 0,
        last_choice: 'c',
        last_correct: false,
        last_confidence: 'sure',
        overconfident_wrong: true,
        wrong_reason: null,
        note: '',
        bookmarked: false,
        next_review_at: past,
        last_answered_at: past,
      },
    ],
  ])

  const queue = buildSmartReviewQueue(qs, map, 5, NOW.getTime())
  assert.deepEqual(
    queue.map((q) => q.id),
    ['overconf-1', 'leech-1', 'due-1', 'new-1', 'new-2']
  )
})

test('buildInterleavedDeck & buildMockExamDeck: 여러 과목을 고르게 섞어 추출한다', () => {
  const qs = [
    ...Array.from({ length: 20 }, (_, i) => makeQ(`s1-${i}`, 'nongchon', i + 1)),
    ...Array.from({ length: 20 }, (_, i) => makeQ(`s2-${i}`, 'gongun', i + 1)),
    ...Array.from({ length: 10 }, (_, i) => makeQ(`s3-${i}`, 'jikje', i + 1)),
  ]
  const interleaved = buildInterleavedDeck(qs, new Map(), 12, () => 0.5)
  assert.equal(interleaved.length, 12)
  assert.equal(new Set(interleaved.slice(0, 3).map((q) => q.subject_id)).size, 3)

  const mock = buildMockExamDeck(qs, 20, () => 0.5)
  assert.equal(mock.length, 20)
  const counts = mock.reduce<Record<string, number>>((acc, q) => {
    acc[q.subject_id] = (acc[q.subject_id] ?? 0) + 1
    return acc
  }, {})
  assert.equal(counts.nongchon, 8)
  assert.equal(counts.gongun, 8)
  assert.equal(counts.jikje, 4)

  const bigPool = [
    ...Array.from({ length: 100 }, (_, i) => makeQ(`b1-${i}`, 'nongchon', i + 1)),
    ...Array.from({ length: 100 }, (_, i) => makeQ(`b2-${i}`, 'gongun', i + 1)),
    ...Array.from({ length: 50 }, (_, i) => makeQ(`b3-${i}`, 'jikje', i + 1)),
  ]
  const mock50 = buildMockExamDeck(bigPool, undefined, () => 0.5)
  assert.equal(mock50.length, 50)
  const counts50 = mock50.reduce<Record<string, number>>((acc, q) => {
    acc[q.subject_id] = (acc[q.subject_id] ?? 0) + 1
    return acc
  }, {})
  assert.equal(counts50.nongchon, 20)
  assert.equal(counts50.gongun, 20)
  assert.equal(counts50.jikje, 10)
})

test('parseExplanation: 관련 법령·정답 이유·오답 분석·조문 원문을 분리한다', () => {
  const sample = `문제 [1] — 【정답】 d — 【해설】
- 관련 법령: [농어촌정비법 제58조]
- 정답 이유: 경미한 사항은 농림축산식품부령으로 정합니다.
- 오답 분석:
  ① 제58조 제1항에 부합한다.

【관련 조문 원문】
제58조 본문 내용`

  const parsed = parseExplanation(sample)
  assert.equal(parsed.lawRef, '[농어촌정비법 제58조]')
  assert.match(parsed.correctReason ?? '', /농림축산식품부령/)
  assert.match(parsed.wrongAnalysis ?? '', /제58조 제1항/)
  assert.match(parsed.statuteText ?? '', /제58조 본문/)
  assert.equal(parsed.rawFallback, null)
})

test('computeStudyActivity: KST 기준으로 연속 학습일과 일별 집계 계산', () => {
  const { streakDays, studiedToday, daily } = computeStudyActivity(
    [
      '2026-12-10T01:00:00.000Z', // KST 12/10
      '2026-12-09T10:00:00.000Z', // KST 12/09
      '2026-12-08T14:00:00.000Z', // KST 12/08
      '2026-12-06T05:00:00.000Z', // KST 12/06 (gap on 12/07)
    ],
    NOW,
    7
  )
  assert.equal(studiedToday, true)
  assert.equal(streakDays, 3)
  assert.equal(daily.length, 7)
  assert.equal(daily[daily.length - 1].count, 1)
})
