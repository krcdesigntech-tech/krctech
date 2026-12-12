/**
 * AI 질문 근거: 3급TEST 사전공개문제 (서버 전용).
 *
 * 실무요령·기술사노트 검색과 같은 방식 — 검색 계획의 핵심어로 문제·해설을 찾고,
 * 문제·정답·해설을 그대로 근거로 넘긴다(공사 내부 규정·법령 문제).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { escapeLike } from '@/lib/retrieval/keyword-core'
import { excerptAround, scoreGuideline } from '@/lib/guidelines/retrieval'

export interface Exam4Match {
  id: string
  exam_year: number
  subject_name: string
  question_num: number
  question: string
  /** 근거 본문(모델에 넘기는 글) */
  content: string
  score: number
}

interface Row {
  id: string
  exam_year: number
  subject_name: string
  question_num: number
  question: string
  choice_a: string
  choice_b: string
  choice_c: string
  choice_d: string
  correct: string
  explanation: string | null
}

const PER_QUERY = 20
const MAX_KEYWORDS = 5
const CHOICE_MARK: Record<string, string> = { a: '①', b: '②', c: '③', d: '④' }

export async function searchExam4(db: SupabaseClient, keywords: string[], limit = 3): Promise<Exam4Match[]> {
  const kws = Array.from(new Set(keywords.map((k) => k.trim()).filter((k) => k.length >= 2))).slice(0, MAX_KEYWORDS)
  if (!kws.length) return []
  try {
    const results = await Promise.all(
      kws.map((kw) => {
        const quoted = `"%${escapeLike(kw).replace(/"/g, '\\"')}%"`
        return db
          .from('exam4_questions')
          .select('id, exam_year, subject_name, question_num, question, choice_a, choice_b, choice_c, choice_d, correct, explanation')
          .or(`question.ilike.${quoted},explanation.ilike.${quoted}`)
          .limit(PER_QUERY)
      })
    )
    const byId = new Map<string, Row>()
    for (const r of results) for (const row of (r.error ? [] : r.data ?? []) as Row[]) byId.set(row.id, row)

    // 낱말 한 종류만 스치듯 나온 문제는 근거로 쓰지 않는다(문제 글에 있으면 예외).
    const minKinds = Math.min(2, kws.length)
    return Array.from(byId.values())
      .map((row) => {
        const body = `${row.question}\n${row.choice_a}\n${row.choice_b}\n${row.choice_c}\n${row.choice_d}\n${row.explanation ?? ''}`
        return { row, body, ...scoreGuideline(row.question, body, kws), inQuestion: kws.some((k) => row.question.includes(k)) }
      })
      .filter((x) => x.kinds >= minKinds || x.inQuestion)
      .sort((a, b) => b.score - a.score || b.row.exam_year - a.row.exam_year)
      .slice(0, limit)
      .map(({ row, score }) => {
        const correctKey = (row.correct ?? '').trim().toLowerCase()
        const choices = (['a', 'b', 'c', 'd'] as const)
          .map((k) => `${CHOICE_MARK[k]} ${row[`choice_${k}` as const]}`)
          .join('\n')
        const explanation = row.explanation ? excerptAround(row.explanation, kws, 900) : ''
        return {
          id: row.id,
          exam_year: row.exam_year,
          subject_name: row.subject_name,
          question_num: row.question_num,
          question: row.question,
          content: `문제: ${row.question}\n${choices}\n정답: ${CHOICE_MARK[correctKey] ?? row.correct}${explanation ? `\n해설: ${explanation}` : ''}`,
          score,
        }
      })
  } catch {
    return [] // 테이블이 없거나 조회 실패 — 다른 근거만으로 답변
  }
}
