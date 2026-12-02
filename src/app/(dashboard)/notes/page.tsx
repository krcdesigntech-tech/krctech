export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { Search, Star, ChevronRight } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { getNoteOutline, listNoteBooks, searchNotes, type NoteBookRow, type NoteSearchHit } from '@/lib/notes/queries'

function Stars({ count }: { count: number }) {
  if (!count) return null
  return (
    <span className="inline-flex items-center gap-0.5 text-accent-amber-ink shrink-0" aria-label={`빈출 ${count}단계`}>
      {Array.from({ length: count }, (_, i) => (
        <Star key={i} size={12} fill="currentColor" aria-hidden="true" />
      ))}
    </span>
  )
}

const href = (params: Record<string, string | undefined>) => {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v)
  const s = sp.toString()
  return s ? `/notes?${s}` : '/notes'
}

/**
 * 기술사노트 — 기술사 강의노트를 책 · 장 · 문제 단위로 본다.
 * 주소: /notes?book=nong&q=낱말&star=1
 */
export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ book?: string; q?: string; star?: string }>
}) {
  const { book: bookParam, q: rawQ, star } = await searchParams
  const q = (rawQ ?? '').trim().slice(0, 80)
  const starOnly = star === '1'

  let books: NoteBookRow[] = []
  let loadError: string | null = null
  try {
    books = await listNoteBooks()
  } catch (e) {
    loadError = (e as Error).message
  }

  if (loadError || books.length === 0) {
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
  let outline: Awaited<ReturnType<typeof getNoteOutline>> | null = null
  if (q) hits = await searchNotes(q, bookParam ? book.id : undefined)
  else outline = await getNoteOutline(book.id)

  const bookTitle = new Map(books.map((b) => [b.id, b.short_title]))

  return (
    <div>
      <Header title="기술사노트" subtitle="기술사 강의노트 · 기출 중심 정리" />

      {/* 책 고르기 */}
      <div className="bg-white border-b border-gray-200 px-4 sm:px-6">
        <div role="tablist" aria-label="책" className="max-w-[880px] mx-auto flex overflow-x-auto">
          {books.map((b) => {
            const active = b.id === book.id && !(q && !bookParam)
            return (
              <Link
                key={b.id}
                href={href({ book: b.id, q: q || undefined })}
                role="tab"
                aria-selected={active}
                className={`px-4 sm:px-5 py-3.5 text-[15px] border-b-2 whitespace-nowrap transition-colors ${
                  active
                    ? 'border-primary-600 text-primary-700 font-bold'
                    : 'border-transparent text-gray-600 font-medium hover:text-gray-900'
                }`}
              >
                {b.short_title}
                <span className="ml-1.5 text-xs font-medium text-gray-500">{b.lecture_count}</span>
              </Link>
            )
          })}
        </div>
      </div>

      <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-6">
        {/* 찾기 */}
        <form action="/notes" method="get" role="search" className="flex gap-2">
          {bookParam && <input type="hidden" name="book" value={book.id} />}
          <label htmlFor="notes-q" className="sr-only">
            기술사노트에서 찾기
          </label>
          <div className="relative flex-1">
            <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input
              id="notes-q"
              name="q"
              defaultValue={q}
              placeholder="낱말로 찾기 (예: 유효우량, 필댐 침투)"
              className="w-full h-11 pl-10 pr-3 rounded-btn border border-gray-300 bg-white text-[15px] text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary/25"
            />
          </div>
          <button
            type="submit"
            className="h-11 px-4 rounded-btn bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700 transition-colors"
          >
            찾기
          </button>
        </form>

        {q ? (
          // ── 찾은 결과 ──────────────────────────────────────────────────
          <section aria-label="찾은 결과" className="mt-6">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="text-base font-bold text-gray-900">
                &lsquo;{q}&rsquo; {hits.length}건{bookParam ? ` · ${book.short_title}` : ' · 전체'}
              </h2>
              <Link href={href({ book: book.id })} className="text-sm font-medium text-primary-700 hover:underline">
                목차로
              </Link>
            </div>
            {hits.length === 0 ? (
              <Card padding="lg" className="text-center">
                <p className="font-semibold text-gray-900">찾는 내용이 없습니다.</p>
                <p className="text-sm text-gray-600 mt-1">낱말을 줄이거나 다른 표현으로 찾아보세요.</p>
              </Card>
            ) : (
              <ul className="space-y-2">
                {hits.map((h) => (
                  <li key={`${h.book_id}/${h.anchor}`}>
                    <Link
                      href={`/notes/${h.book_id}/${encodeURIComponent(h.anchor)}`}
                      className="block px-4 py-3.5 rounded-card border border-gray-200 bg-white hover:border-primary-600 transition-colors"
                    >
                      <span className="flex items-center gap-2 flex-wrap">
                        <Badge variant="primary">{bookTitle.get(h.book_id) ?? ''}</Badge>
                        {h.label && <span className="text-xs font-medium text-gray-600">{h.label}</span>}
                        <Stars count={h.stars} />
                      </span>
                      <span className="block mt-1.5 font-semibold text-gray-900">{h.title}</span>
                      <span className="block mt-1 text-[13px] leading-relaxed text-gray-600 line-clamp-2">{h.excerpt}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {hits.length >= 40 && (
              <p className="mt-3 text-sm text-gray-600">앞의 40건만 보여 줍니다. 낱말을 더 넣어 좁혀 보세요.</p>
            )}
          </section>
        ) : (
          // ── 목차 ───────────────────────────────────────────────────────
          <section aria-label="목차" className="mt-6">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="text-base font-bold text-gray-900">{book.title}</h2>
              <Link
                href={href({ book: book.id, star: starOnly ? undefined : '1' })}
                aria-pressed={starOnly}
                className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-full border text-sm font-medium transition-colors ${
                  starOnly
                    ? 'border-accent-amber-ink bg-accent-amber-light text-accent-amber-ink'
                    : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400'
                }`}
              >
                <Star size={14} fill={starOnly ? 'currentColor' : 'none'} aria-hidden="true" />
                빈출만
              </Link>
            </div>
            <div className="space-y-2.5">
              {outline!.chapters.map((ch, i) => {
                const items = outline!.lectures.filter(
                  (l) => l.chapter_num === ch.num && (!starOnly || l.stars > 0)
                )
                if (!items.length) return null
                return (
                  <details
                    key={ch.num}
                    open={i === 0 || starOnly}
                    className="group rounded-card border border-gray-200 bg-white"
                  >
                    <summary className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 cursor-pointer list-none">
                      <span className="font-bold text-gray-900">{ch.title}</span>
                      <span className="flex items-center gap-2 shrink-0 text-sm text-gray-600">
                        {items.length}
                        <ChevronRight size={16} className="transition-transform group-open:rotate-90" aria-hidden="true" />
                      </span>
                    </summary>
                    <ul className="border-t border-gray-200 divide-y divide-gray-200">
                      {items.map((l) => (
                        <li key={l.anchor}>
                          <Link
                            href={`/notes/${book.id}/${encodeURIComponent(l.anchor)}`}
                            className="flex items-center gap-3 px-4 sm:px-5 py-3 hover:bg-gray-100 transition-colors"
                          >
                            {l.label && (
                              <span className="shrink-0 w-14 text-xs font-medium text-gray-600">{l.label}</span>
                            )}
                            <span className="flex-1 min-w-0 text-[15px] text-gray-900">{l.title}</span>
                            <Stars count={l.stars} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                )
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
