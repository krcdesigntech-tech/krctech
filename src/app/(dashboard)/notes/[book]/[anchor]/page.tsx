export const dynamic = 'force-dynamic'

import { notFound, redirect } from 'next/navigation'
import { Header } from '@/components/layout/Header'
import { getCurrentUser } from '@/lib/supabase/auth'
import { NoteLectureClient } from '@/components/notes/NoteLectureClient'
import {
  getNoteLecture,
  listBookmarkedAnchors,
  listNoteBooks,
  listReadAnchors,
} from '@/lib/notes/queries'

export default async function NoteLecturePage({
  params,
  searchParams,
}: {
  params: Promise<{ book: string; anchor: string }>
  searchParams: Promise<{ from?: string; q?: string; scope?: string }>
}) {
  const [{ book: bookId, anchor: rawAnchor }, sp] = await Promise.all([params, searchParams])
  const anchor = decodeURIComponent(rawAnchor)
  if (!/^[a-z0-9]{1,16}$/.test(bookId) || !/^[\w-]{1,40}$/.test(anchor)) notFound()

  const user = await getCurrentUser()
  if (!user) redirect('/login')

  // 책·항목·목차는 서버 캐시에서 즉시 읽고, 읽음·북마크만 계정별로 조회한다.
  const [found, books, readAnchors, bookmarkedAnchors] = await Promise.all([
    getNoteLecture(bookId, anchor),
    listNoteBooks(),
    listReadAnchors(user.id, bookId).catch(() => [] as string[]),
    listBookmarkedAnchors(user.id, bookId).catch(() => [] as string[]),
  ])
  if (!found) notFound()

  const {
    lecture,
    prev,
    next,
    chapter,
    chapterLectures,
    chapterIndex,
    allChapters,
    prevChapter,
    nextChapter,
  } = found
  const book = books.find((b) => b.id === bookId)
  const bookShortTitle = book?.short_title ?? ''

  const fromSearch = sp.from === 'search' && !!sp.q?.trim()
  const backHref = fromSearch
    ? `/notes?q=${encodeURIComponent(sp.q!.trim())}${sp.scope ? `&book=${encodeURIComponent(sp.scope)}` : ''}`
    : `/notes?book=${bookId}`
  const backLabel = fromSearch ? '검색 결과' : '목차'

  const askHref = `/dashboard?q=${encodeURIComponent(`${lecture.title}에 대해 설명해줘`)}`

  const readSet = new Set(readAnchors)
  const bookmarkSet = new Set(bookmarkedAnchors)
  const chapterAnchorSet = new Set(chapterLectures.map((l) => l.anchor))

  return (
    <div>
      <Header title="기술사노트" subtitle={[bookShortTitle, chapter?.title].filter(Boolean).join(' · ')} />
      <NoteLectureClient
        key={`${bookId}/${anchor}`}
        bookId={bookId}
        bookShortTitle={bookShortTitle}
        lecture={lecture}
        chapter={chapter}
        chapterLectures={chapterLectures}
        chapterIndex={chapterIndex}
        allChapters={allChapters}
        prevChapter={prevChapter}
        nextChapter={nextChapter}
        prev={prev}
        next={next}
        initialRead={readSet.has(anchor)}
        initialBookmarked={bookmarkSet.has(anchor)}
        chapterReadAnchors={readAnchors.filter((a) => chapterAnchorSet.has(a))}
        chapterBookmarkedAnchors={bookmarkedAnchors.filter((a) => chapterAnchorSet.has(a))}
        backHref={backHref}
        backLabel={backLabel}
        askHref={askHref}
      />
    </div>
  )
}
