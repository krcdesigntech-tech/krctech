export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { Header } from '@/components/layout/Header'
import { Card } from '@/components/ui/Card'
import { getCurrentUser } from '@/lib/supabase/auth'
import { NotesBrowser } from '@/components/notes/NotesBrowser'
import {
  getNoteOutline,
  listBookmarkedAnchors,
  listNoteBooks,
  listReadAnchors,
  searchNotes,
  type NoteBookRow,
  type NoteSearchHit,
} from '@/lib/notes/queries'

/**
 * 기술사노트 — 기술사 강의노트를 책 · 장 · 문제 단위로 본다.
 * 주소: /notes?book=nong&q=낱말
 */
export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ book?: string; q?: string }>
}) {
  // 사용자 확인과 책 목록(서버 캐시)을 동시에 읽는다.
  const [user, { book: bookParam, q: rawQ }, booksResult] = await Promise.all([
    getCurrentUser(),
    searchParams,
    listNoteBooks()
      .then((data) => ({ data, error: null as string | null }))
      .catch((e: Error) => ({ data: [] as NoteBookRow[], error: e.message })),
  ])
  if (!user) redirect('/login')

  const q = (rawQ ?? '').trim().slice(0, 80)
  const books = booksResult.data

  if (booksResult.error || books.length === 0) {
    return (
      <div>
        <Header title="기술사노트" />
        <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-8">
          <Card padding="lg" className="text-center">
            <p className="font-semibold text-gray-900">기술사노트를 준비하고 있습니다.</p>
            <p className="text-sm text-gray-600 mt-1">자료가 들어오면 여기에 표시됩니다.</p>
          </Card>
        </div>
      </div>
    )
  }

  const book = books.find((b) => b.id === bookParam) ?? books[0]

  let hits: NoteSearchHit[] = []
  let initialOutline: {
    chapters: Awaited<ReturnType<typeof getNoteOutline>>['chapters']
    lectures: Awaited<ReturnType<typeof getNoteOutline>>['lectures']
    readAnchors: string[]
    bookmarkedAnchors: string[]
  } | null = null

  if (q) {
    hits = await searchNotes(q, bookParam ? book.id : undefined)
  } else {
    // 읽음·북마크 표시를 못 읽어도 목차는 보여 준다.
    const [outline, readAnchors, bookmarkedAnchors] = await Promise.all([
      getNoteOutline(book.id),
      listReadAnchors(user.id, book.id).catch(() => [] as string[]),
      listBookmarkedAnchors(user.id, book.id).catch(() => [] as string[]),
    ])
    initialOutline = {
      chapters: outline.chapters,
      lectures: outline.lectures,
      readAnchors,
      bookmarkedAnchors,
    }
  }

  return (
    <div>
      <Header title="기술사노트" subtitle="기술사 강의노트 · 기출 중심 정리" />
      <NotesBrowser
        books={books}
        initialBookId={book.id}
        hasBookParam={!!bookParam}
        query={q}
        initialOutline={initialOutline}
        searchHits={hits}
      />
    </div>
  )
}
