/**
 * 기술사노트 조회 (서버 전용).
 *
 * 테이블에 허용 정책이 없어 관리 클라이언트로만 읽는다. 호출하는 화면·API 는 모두
 * 미들웨어의 로그인·본인확인 관문 뒤에 있다.
 */
import { createAdminClient } from '@/lib/supabase/admin'
import { escapeLike } from '@/lib/retrieval/keyword-core'
import { excerptAround } from '@/lib/guidelines/retrieval'

export interface NoteBookRow {
  id: string
  title: string
  short_title: string
  ord: number
  lecture_count: number
}

export interface NoteChapterRow {
  num: number
  key: string
  title: string
}

export interface NoteLectureItem {
  anchor: string
  chapter_num: number
  ord: number
  label: string
  title: string
  stars: number
}

export interface NoteLectureFull extends NoteLectureItem {
  book_id: string
  exam_refs: string | null
  html: string
}

const ITEM_COLUMNS = 'anchor, chapter_num, ord, label, title, stars'

export async function listNoteBooks(): Promise<NoteBookRow[]> {
  const { data, error } = await createAdminClient()
    .from('exam_note_books')
    .select('id, title, short_title, ord, lecture_count')
    .order('ord')
  if (error) throw new Error(error.message)
  return (data ?? []) as NoteBookRow[]
}

export async function getNoteOutline(
  bookId: string
): Promise<{ chapters: NoteChapterRow[]; lectures: NoteLectureItem[] }> {
  const db = createAdminClient()
  const [chapters, lectures] = await Promise.all([
    db.from('exam_note_chapters').select('num, key, title').eq('book_id', bookId).order('num'),
    // 한 책이 1000 항목을 넘으면 PostgREST 기본 한도에 걸리므로 범위를 명시한다.
    db.from('exam_note_lectures').select(ITEM_COLUMNS).eq('book_id', bookId).order('ord').range(0, 4999),
  ])
  if (chapters.error) throw new Error(chapters.error.message)
  if (lectures.error) throw new Error(lectures.error.message)
  return {
    chapters: (chapters.data ?? []) as NoteChapterRow[],
    lectures: (lectures.data ?? []) as NoteLectureItem[],
  }
}

export async function getNoteLecture(bookId: string, anchor: string) {
  const db = createAdminClient()
  const { data, error } = await db
    .from('exam_note_lectures')
    .select(`book_id, exam_refs, html, ${ITEM_COLUMNS}`)
    .eq('book_id', bookId)
    .eq('anchor', anchor)
    .maybeSingle()
  if (error) throw new Error(error.message)
  const lecture = data as NoteLectureFull | null
  if (!lecture) return null

  const [prev, next, chapter] = await Promise.all([
    db.from('exam_note_lectures').select('anchor, title, label').eq('book_id', bookId).eq('ord', lecture.ord - 1).maybeSingle(),
    db.from('exam_note_lectures').select('anchor, title, label').eq('book_id', bookId).eq('ord', lecture.ord + 1).maybeSingle(),
    db.from('exam_note_chapters').select('num, key, title').eq('book_id', bookId).eq('num', lecture.chapter_num).maybeSingle(),
  ])
  type Neighbor = { anchor: string; title: string; label: string } | null
  return {
    lecture,
    prev: prev.data as Neighbor,
    next: next.data as Neighbor,
    chapter: chapter.data as NoteChapterRow | null,
  }
}

export interface NoteSearchHit extends NoteLectureItem {
  book_id: string
  excerpt: string
}

/** 제목·본문에서 낱말을 찾는다(띄어 쓴 낱말은 모두 들어 있어야 한다). */
export async function searchNotes(query: string, bookId?: string, limit = 40): Promise<NoteSearchHit[]> {
  const words = query.trim().split(/\s+/).filter((w) => w.length >= 1).slice(0, 5)
  if (!words.length) return []
  let q = createAdminClient()
    .from('exam_note_lectures')
    .select(`book_id, plain, ${ITEM_COLUMNS}`)
    .order('book_id')
    .order('ord')
    .limit(limit)
  if (bookId) q = q.eq('book_id', bookId)
  for (const w of words) {
    const p = `%${escapeLike(w)}%`
    // 제목 또는 본문. 값에 쉼표·괄호가 있으면 or() 문법이 깨지므로 큰따옴표로 감싼다.
    const quoted = `"${p.replace(/"/g, '\\"')}"`
    q = q.or(`title.ilike.${quoted},plain.ilike.${quoted}`)
  }
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return ((data ?? []) as Array<NoteLectureItem & { book_id: string; plain: string }>).map(({ plain, ...rest }) => ({
    ...rest,
    excerpt: excerptAround(plain, words, 160),
  }))
}

// ── 읽음 표시 (계정별) ─────────────────────────────────────────────────────

/** 이 사용자가 이 책에서 읽었다고 표시한 항목의 anchor 목록. */
export async function listReadAnchors(userId: string, bookId: string): Promise<string[]> {
  const { data, error } = await createAdminClient()
    .from('exam_note_reads')
    .select('anchor')
    .eq('user_id', userId)
    .eq('book_id', bookId)
    .range(0, 4999)
  if (error) throw new Error(error.message)
  return ((data ?? []) as Array<{ anchor: string }>).map((r) => r.anchor)
}

export async function isNoteRead(userId: string, bookId: string, anchor: string): Promise<boolean> {
  const { data } = await createAdminClient()
    .from('exam_note_reads')
    .select('anchor')
    .eq('user_id', userId)
    .eq('book_id', bookId)
    .eq('anchor', anchor)
    .maybeSingle()
  return !!data
}

/**
 * 읽음 표시를 켜거나 끈다. anchors 는 그 책에 실제로 있는 항목만 반영한다
 * (없는 항목 이름으로 행이 쌓이지 않게). 반영한 개수를 돌려준다.
 */
export async function setNotesRead(
  userId: string,
  bookId: string,
  anchors: string[],
  read: boolean
): Promise<number> {
  const db = createAdminClient()
  const wanted = Array.from(new Set(anchors)).slice(0, 2000)
  if (!wanted.length) return 0

  const { data: existing, error: lookupError } = await db
    .from('exam_note_lectures')
    .select('anchor')
    .eq('book_id', bookId)
    .in('anchor', wanted)
    .range(0, 4999)
  if (lookupError) throw new Error(lookupError.message)
  const valid = ((existing ?? []) as Array<{ anchor: string }>).map((r) => r.anchor)
  if (!valid.length) return 0

  if (read) {
    const now = new Date().toISOString()
    const { error } = await db
      .from('exam_note_reads')
      .upsert(
        valid.map((anchor) => ({ user_id: userId, book_id: bookId, anchor, read_at: now })),
        { onConflict: 'user_id,book_id,anchor', ignoreDuplicates: true }
      )
    if (error) throw new Error(error.message)
  } else {
    const { error } = await db
      .from('exam_note_reads')
      .delete()
      .eq('user_id', userId)
      .eq('book_id', bookId)
      .in('anchor', valid)
    if (error) throw new Error(error.message)
  }
  return valid.length
}
