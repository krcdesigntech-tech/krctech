/**
 * AI 질문 근거: 기술사노트 (서버 전용).
 *
 * 실무요령 검색과 같은 방식 — 검색 계획의 핵심어로 찾고, 낱말이 몰린 구간을 근거로 넘긴다.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { escapeLike } from '@/lib/retrieval/keyword-core'
import { excerptAround, scoreGuideline } from '@/lib/guidelines/retrieval'

export interface ExamNoteMatch {
  book_id: string
  book_title: string
  anchor: string
  label: string
  title: string
  excerpt: string
  score: number
}

interface Row {
  book_id: string
  anchor: string
  label: string
  title: string
  plain: string
}

const PER_QUERY = 25
const MAX_KEYWORDS = 5

export async function searchExamNotes(
  db: SupabaseClient,
  keywords: string[],
  limit = 3
): Promise<ExamNoteMatch[]> {
  const kws = Array.from(new Set(keywords.map((k) => k.trim()).filter((k) => k.length >= 2))).slice(0, MAX_KEYWORDS)
  if (!kws.length) return []
  try {
    const [books, ...results] = await Promise.all([
      db.from('exam_note_books').select('id, short_title'),
      ...kws.map((kw) => {
        const quoted = `"%${escapeLike(kw).replace(/"/g, '\\"')}%"`
        return db
          .from('exam_note_lectures')
          .select('book_id, anchor, label, title, plain')
          .or(`title.ilike.${quoted},plain.ilike.${quoted}`)
          .limit(PER_QUERY)
      }),
    ])
    const bookTitle = new Map(((books.data ?? []) as Array<{ id: string; short_title: string }>).map((b) => [b.id, b.short_title]))
    const byKey = new Map<string, Row>()
    for (const r of results) for (const row of (r.error ? [] : r.data ?? []) as Row[]) byKey.set(`${row.book_id}/${row.anchor}`, row)

    // 낱말 한 종류만 스치듯 나온 항목은 근거로 쓰지 않는다(제목에 있으면 예외).
    const minKinds = Math.min(2, kws.length)
    return Array.from(byKey.values())
      .map((row) => ({ row, ...scoreGuideline(row.title, row.plain, kws), inTitle: kws.some((k) => row.title.includes(k)) }))
      .filter((x) => x.kinds >= minKinds || x.inTitle)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ row, score }) => ({
        book_id: row.book_id,
        book_title: bookTitle.get(row.book_id) ?? '',
        anchor: row.anchor,
        label: row.label,
        title: row.title,
        excerpt: excerptAround(row.plain, kws, 1200),
        score,
      }))
  } catch {
    return [] // 테이블이 없거나 조회 실패 — 다른 근거만으로 답변
  }
}
