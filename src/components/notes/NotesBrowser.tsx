'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Search, Star } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { NoteOutline } from '@/components/notes/NoteOutline'
import {
  fetchBookOutline,
  getCachedOutline,
  seedOutlineCache,
  type CachedBookOutline,
} from '@/components/notes/outline-cache'
import type { NoteBookRow, NoteSearchHit } from '@/lib/notes/queries'

interface Props {
  books: NoteBookRow[]
  initialBookId: string
  /** 주소에 book=... 이 명시되어 있었는지(검색 범위 표시용) */
  hasBookParam: boolean
  query: string
  initialOutline: CachedBookOutline | null
  searchHits: NoteSearchHit[]
}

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

function searchHref(params: Record<string, string | undefined>) {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v)
  const s = sp.toString()
  return s ? `/notes?${s}` : '/notes'
}

function OutlineSkeleton() {
  return (
    <div className="mt-5 space-y-3 animate-pulse" aria-busy="true" aria-label="목차 불러오는 중">
      <div className="h-5 w-44 rounded bg-gray-200" />
      <div className="h-[74px] rounded-card border border-gray-200 bg-white px-5 py-4 space-y-2.5">
        <div className="flex justify-between">
          <div className="h-4 w-16 rounded bg-gray-200" />
          <div className="h-4 w-24 rounded bg-gray-200" />
        </div>
        <div className="h-2 w-full rounded-full bg-gray-200" />
      </div>
      <div className="space-y-2.5 pt-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-[52px] rounded-card border border-gray-200 bg-white px-5 flex items-center gap-3">
            <div className="w-6 h-6 rounded-full bg-gray-200 shrink-0" />
            <div className="h-4 w-48 rounded bg-gray-200" />
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * 기술사노트 책 탭 + 목차.
 *
 * 검색 중이 아닐 때는 책 탭 전환을 서버 왕복 없이 클라이언트에서 즉시 처리한다.
 * 다른 책 목차는 화면이 열린 뒤 백그라운드에서 미리 받아 두어 탭을 누르는 순간 바로 바뀐다.
 */
export function NotesBrowser({
  books,
  initialBookId,
  hasBookParam,
  query,
  initialOutline,
  searchHits,
}: Props) {
  if (initialOutline) {
    const existing = getCachedOutline(initialBookId)
    if (!existing) seedOutlineCache(initialBookId, initialOutline)
  }

  const [activeBookId, setActiveBookId] = useState(initialBookId)
  const [outline, setOutline] = useState<CachedBookOutline | null>(
    () => getCachedOutline(initialBookId) ?? initialOutline
  )
  const [loadingBookId, setLoadingBookId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const tabRefs = useRef<Map<string, HTMLElement>>(new Map())

  // 서버에서 다른 초기 props 로 다시 렌더될 때(예: 검색 해제, 외부 링크) 동기화.
  useEffect(() => {
    setActiveBookId(initialBookId)
    if (initialOutline) {
      setOutline(seedOutlineCache(initialBookId, initialOutline))
    }
    setLoadingBookId(null)
    setLoadError(null)
  }, [initialBookId, initialOutline, query])

  // 모바일 가로 탭에서 선택된 탭이 화면 밖으로 잘리지 않도록 중앙으로 스크롤한다.
  useEffect(() => {
    const el = tabRefs.current.get(activeBookId)
    if (el) {
      el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
    }
  }, [activeBookId])

  // 화면이 안정되면 나머지 책의 목차를 백그라운드에서 미리 가져온다.
  useEffect(() => {
    if (query) return
    const others = books.filter((b) => b.id !== initialBookId)
    if (!others.length) return
    const timer = window.setTimeout(() => {
      for (const b of others) {
        if (!getCachedOutline(b.id)) {
          fetchBookOutline(b.id).catch(() => {})
        }
      }
    }, 150)
    return () => window.clearTimeout(timer)
  }, [books, initialBookId, query])

  const activeBook = books.find((b) => b.id === activeBookId) ?? books[0]
  const bookTitleMap = new Map(books.map((b) => [b.id, b.short_title]))

  function prefetchBook(bookId: string) {
    if (!query && !getCachedOutline(bookId)) {
      fetchBookOutline(bookId).catch(() => {})
    }
  }

  function handleSelectBook(bookId: string) {
    if (bookId === activeBookId && outline) return
    setActiveBookId(bookId)
    setLoadError(null)
    window.history.replaceState(null, '', searchHref({ book: bookId }))

    const cached = getCachedOutline(bookId)
    if (cached) {
      setOutline(cached)
      setLoadingBookId(null)
      return
    }

    setOutline(null)
    setLoadingBookId(bookId)
    fetchBookOutline(bookId)
      .then((data) => {
        setActiveBookId((cur) => {
          if (cur === bookId) {
            setOutline(data)
            setLoadingBookId(null)
          }
          return cur
        })
      })
      .catch((e) => {
        setActiveBookId((cur) => {
          if (cur === bookId) {
            setLoadError((e as Error).message)
            setLoadingBookId(null)
          }
          return cur
        })
      })
  }

  const backSearchQuery = query
    ? `?from=search&q=${encodeURIComponent(query)}${hasBookParam ? `&scope=${encodeURIComponent(activeBook.id)}` : ''}`
    : ''

  return (
    <>
      {/* 책 고르기 — 모바일(390px)에서도 4개 탭이 한눈에 보이도록 컴팩트 여백 + 자동 중앙 스크롤 */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-gray-200 px-2 sm:px-6">
        <div
          role="tablist"
          aria-label="책"
          className="max-w-[880px] mx-auto flex overflow-x-auto scrollbar-thin"
        >
          {books.map((b) => {
            const active = b.id === activeBook.id && !(query && !hasBookParam)
            const cls = `flex-1 sm:flex-none px-1.5 sm:px-5 py-2.5 sm:py-3.5 text-[13px] sm:text-[15px] leading-tight border-b-2 whitespace-nowrap text-center transition-colors ${
              active
                ? 'border-primary-600 text-primary-700 font-bold'
                : 'border-transparent text-gray-600 font-medium hover:text-gray-900'
            }`

            if (query) {
              return (
                <Link
                  key={b.id}
                  ref={(el) => {
                    if (el) tabRefs.current.set(b.id, el)
                  }}
                  href={searchHref({ book: b.id, q: query })}
                  role="tab"
                  aria-selected={active}
                  className={cls}
                >
                  {b.short_title}
                  <span className="block sm:inline sm:ml-1.5 mt-0.5 sm:mt-0 text-[11px] sm:text-xs font-medium text-gray-500 tabular-nums">
                    {b.lecture_count}
                  </span>
                </Link>
              )
            }

            return (
              <button
                key={b.id}
                ref={(el) => {
                  if (el) tabRefs.current.set(b.id, el)
                }}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectBook(b.id)}
                onMouseEnter={() => prefetchBook(b.id)}
                onTouchStart={() => prefetchBook(b.id)}
                className={cls}
              >
                {b.short_title}
                <span className="block sm:inline sm:ml-1.5 mt-0.5 sm:mt-0 text-[11px] sm:text-xs font-medium text-gray-500 tabular-nums">
                  {b.lecture_count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-5 sm:py-6">
        {/* 전체 본문 찾기 */}
        <form action="/notes" method="get" role="search" className="flex gap-2">
          {hasBookParam && query && <input type="hidden" name="book" value={activeBook.id} />}
          <label htmlFor="notes-q" className="sr-only">
            기술사노트 본문 전체에서 찾기
          </label>
          <div className="relative flex-1">
            <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input
              id="notes-q"
              name="q"
              defaultValue={query}
              placeholder="본문 전체에서 찾기 (예: 유효우량, 필댐 침투, 내진설계)"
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

        {query ? (
          // ── 찾은 결과 ──────────────────────────────────────────────────
          <section aria-label="찾은 결과" className="mt-6">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="text-base font-bold text-gray-900">
                &lsquo;{query}&rsquo; {searchHits.length}건{hasBookParam ? ` · ${activeBook.short_title}` : ' · 전체'}
              </h2>
              <Link href={searchHref({ book: activeBook.id })} className="text-sm font-medium text-primary-700 hover:underline">
                목차로
              </Link>
            </div>
            {searchHits.length === 0 ? (
              <Card padding="lg" className="text-center">
                <p className="font-semibold text-gray-900">찾는 내용이 없습니다.</p>
                <p className="text-sm text-gray-600 mt-1">낱말을 줄이거나 다른 표현으로 찾아보세요.</p>
              </Card>
            ) : (
              <ul className="space-y-2">
                {searchHits.map((h) => (
                  <li key={`${h.book_id}/${h.anchor}`}>
                    <Link
                      href={`/notes/${h.book_id}/${encodeURIComponent(h.anchor)}${backSearchQuery}`}
                      className="block px-4 py-3.5 rounded-card border border-gray-200 bg-white hover:border-primary-600 transition-colors"
                    >
                      <span className="flex items-center gap-2 flex-wrap">
                        <Badge variant="primary">{bookTitleMap.get(h.book_id) ?? ''}</Badge>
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
            {searchHits.length >= 40 && (
              <p className="mt-3 text-sm text-gray-600">앞의 40건만 보여 줍니다. 낱말을 더 넣어 좁혀 보세요.</p>
            )}
          </section>
        ) : loadError ? (
          <Card padding="lg" className="mt-6 text-center">
            <p className="font-semibold text-gray-900">{loadError}</p>
            <button
              type="button"
              onClick={() => handleSelectBook(activeBook.id)}
              className="mt-3 text-sm font-semibold text-primary-700 hover:underline"
            >
              다시 시도
            </button>
          </Card>
        ) : loadingBookId || !outline ? (
          <OutlineSkeleton />
        ) : (
          <NoteOutline
            key={activeBook.id}
            bookId={activeBook.id}
            bookTitle={activeBook.title}
            chapters={outline.chapters}
            lectures={outline.lectures}
            initialRead={outline.readAnchors}
            initialBookmarked={outline.bookmarkedAnchors}
          />
        )}
      </div>
    </>
  )
}
