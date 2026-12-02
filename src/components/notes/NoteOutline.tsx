'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Bookmark, Check, ChevronRight, ChevronsDownUp, ChevronsUpDown, Play, Search, Star, X } from 'lucide-react'
import { saveNoteBookmark, saveNotesRead } from './read-client'
import {
  loadBookUiState,
  loadLastVisited,
  saveBookUiState,
  type LastVisitedNote,
  type NoteFilter,
} from './notes-session'
import type { NoteChapterRow, NoteLectureItem } from '@/lib/notes/queries'

interface Props {
  bookId: string
  bookTitle: string
  chapters: NoteChapterRow[]
  lectures: NoteLectureItem[]
  /** 이 계정이 읽었다고 표시한 항목 */
  initialRead: string[]
  /** 이 계정이 다시 볼 문제(북마크)로 표시한 항목 */
  initialBookmarked: string[]
}

/**
 * 기술사노트 목차 — 읽음·북마크 체크, 열린 장·필터·스크롤 복원, 이어서 공부하기, 제목 빠른 필터.
 */
export function NoteOutline({
  bookId,
  bookTitle,
  chapters,
  lectures,
  initialRead,
  initialBookmarked,
}: Props) {
  const [read, setRead] = useState<Set<string>>(() => new Set(initialRead))
  const [bookmarked, setBookmarked] = useState<Set<string>>(() => new Set(initialBookmarked))
  const [filter, setFilter] = useState<NoteFilter>('all')
  const [titleQuery, setTitleQuery] = useState('')
  const [openChapters, setOpenChapters] = useState<Set<number>>(() =>
    new Set(chapters.length ? [chapters[0].num] : [])
  )
  const [lastVisited, setLastVisited] = useState<LastVisitedNote | null>(null)
  const [error, setError] = useState<string | null>(null)
  const hydratedRef = useRef(false)

  // 마운트 시 브라우저에 저장된 열린 장·필터·마지막 본 항목·스크롤 위치를 복원한다.
  useEffect(() => {
    const ui = loadBookUiState(bookId)
    const last = loadLastVisited(bookId)
    setLastVisited(last)
    setFilter(ui.filter)
    setTitleQuery(ui.titleQuery)
    if (ui.openChapters !== null) {
      setOpenChapters(new Set(ui.openChapters))
    } else if (last) {
      setOpenChapters(new Set([last.chapterNum]))
    } else if (chapters.length) {
      setOpenChapters(new Set([chapters[0].num]))
    }
    hydratedRef.current = true

    if (ui.scrollY > 0) {
      requestAnimationFrame(() => {
        window.scrollTo({ top: ui.scrollY, behavior: 'instant' as ScrollBehavior })
      })
    }
  }, [bookId, chapters])

  // 사용자가 바꾼 열린 장·필터·제목 필터를 sessionStorage 에 저장한다.
  useEffect(() => {
    if (!hydratedRef.current) return
    saveBookUiState(bookId, {
      openChapters: Array.from(openChapters),
      filter,
      titleQuery,
    })
  }, [bookId, openChapters, filter, titleQuery])

  const byChapter = useMemo(() => {
    const map = new Map<number, NoteLectureItem[]>()
    for (const l of lectures) {
      const list = map.get(l.chapter_num)
      if (list) list.push(l)
      else map.set(l.chapter_num, [l])
    }
    return map
  }, [lectures])

  const total = lectures.length
  const readCount = lectures.reduce((n, l) => n + (read.has(l.anchor) ? 1 : 0), 0)
  const bookmarkCount = lectures.reduce((n, l) => n + (bookmarked.has(l.anchor) ? 1 : 0), 0)
  const starCount = useMemo(() => lectures.reduce((n, l) => n + (l.stars > 0 ? 1 : 0), 0), [lectures])
  const percent = total ? Math.round((readCount / total) * 100) : 0

  // 빈출 항목이 없는 책(예: 토목시공)에서 star 필터가 남아 있으면 전체로 되돌린다.
  useEffect(() => {
    if (filter === 'star' && starCount === 0) setFilter('all')
  }, [filter, starCount])

  const normalizedTitleQuery = titleQuery.trim().toLowerCase()
  const titleWords = useMemo(
    () => (normalizedTitleQuery ? normalizedTitleQuery.split(/\s+/).filter(Boolean) : []),
    [normalizedTitleQuery]
  )

  const visibleChapters = useMemo(() => {
    return chapters
      .map((ch) => {
        const all = byChapter.get(ch.num) ?? []
        if (!all.length) return null
        const items = all.filter((l) => {
          if (filter === 'star' && l.stars <= 0) return false
          if (filter === 'unread' && read.has(l.anchor)) return false
          if (filter === 'bookmark' && !bookmarked.has(l.anchor)) return false
          if (titleWords.length) {
            const hay = `${l.label} ${l.title}`.toLowerCase()
            if (!titleWords.every((w) => hay.includes(w))) return false
          }
          return true
        })
        if (!items.length) return null
        return { ch, all, items }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
  }, [chapters, byChapter, filter, read, bookmarked, titleWords])

  // "이어서 공부하기" 대상: 최근 본 항목이 유효하면 그 항목, 없으면 안 읽은 첫 항목.
  const resumeTarget = useMemo(() => {
    if (lastVisited) {
      const found = lectures.find((l) => l.anchor === lastVisited.anchor)
      if (found) return { kind: 'recent' as const, item: found }
    }
    const firstUnread = lectures.find((l) => !read.has(l.anchor))
    if (firstUnread) return { kind: 'unread' as const, item: firstUnread }
    return null
  }, [lastVisited, lectures, read])

  const allVisibleOpen =
    visibleChapters.length > 0 && visibleChapters.every(({ ch }) => openChapters.has(ch.num))

  function toggleChapterOpen(chapterNum: number) {
    setOpenChapters((prev) => {
      const copy = new Set(prev)
      if (copy.has(chapterNum)) copy.delete(chapterNum)
      else copy.add(chapterNum)
      return copy
    })
  }

  function toggleAllChapters() {
    if (allVisibleOpen) {
      setOpenChapters(new Set())
    } else {
      setOpenChapters(new Set(visibleChapters.map(({ ch }) => ch.num)))
    }
  }

  function rememberScroll() {
    saveBookUiState(bookId, { scrollY: window.scrollY })
  }

  async function toggleRead(anchors: string[], next: boolean) {
    setError(null)
    const before = read
    setRead((prev) => {
      const copy = new Set(prev)
      for (const a of anchors) {
        if (next) copy.add(a)
        else copy.delete(a)
      }
      return copy
    })
    try {
      await saveNotesRead(bookId, anchors, next)
    } catch (e) {
      setRead(before)
      setError((e as Error).message)
    }
  }

  async function toggleBookmark(anchor: string) {
    setError(null)
    const next = !bookmarked.has(anchor)
    const before = bookmarked
    setBookmarked((prev) => {
      const copy = new Set(prev)
      if (next) copy.add(anchor)
      else copy.delete(anchor)
      return copy
    })
    try {
      await saveNoteBookmark(bookId, anchor, next)
    } catch (e) {
      setBookmarked(before)
      setError((e as Error).message)
    }
  }

  const filterButtons: Array<{ key: NoteFilter; label: string; count?: number }> = [
    { key: 'all', label: '전체' },
    { key: 'unread', label: '안 읽은 것', count: total - readCount },
    { key: 'bookmark', label: '다시 보기', count: bookmarkCount },
    ...(starCount > 0 ? [{ key: 'star' as const, label: '빈출', count: starCount }] : []),
  ]

  const isFiltered = filter !== 'all' || titleWords.length > 0

  return (
    <section aria-label="목차" className="mt-5">
      <h2 className="text-base font-bold text-gray-900">{bookTitle}</h2>

      {/* 책 진도 + 이어서 공부하기 */}
      <div className="mt-3 rounded-card border border-gray-200 bg-white px-4 sm:px-5 py-3.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-medium text-gray-700">읽은 항목</span>
          <span className="text-sm font-semibold text-gray-900 tabular-nums">
            {readCount} / {total} <span className="text-gray-600 font-medium">({percent}%)</span>
          </span>
        </div>
        <div
          className="mt-2 h-2 bg-gray-200 rounded-full overflow-hidden"
          role="progressbar"
          aria-label="읽은 항목"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={readCount}
        >
          <div className="h-full bg-status-success rounded-full transition-all" style={{ width: `${percent}%` }} />
        </div>

        {resumeTarget && (
          <div className="mt-3 pt-3 border-t border-gray-100">
            <Link
              href={`/notes/${bookId}/${encodeURIComponent(resumeTarget.item.anchor)}`}
              onClick={rememberScroll}
              className="group flex items-center gap-2.5 text-sm text-primary-700 hover:text-primary-800"
            >
              <span className="inline-flex items-center gap-1 shrink-0 px-2 py-0.5 rounded-full bg-primary-light text-xs font-semibold">
                <Play size={11} fill="currentColor" aria-hidden="true" />
                {resumeTarget.kind === 'recent' ? '이어서 보기' : '학습 시작'}
              </span>
              <span className="min-w-0 truncate font-medium text-gray-900 group-hover:text-primary-700">
                {resumeTarget.item.label && (
                  <span className="text-gray-500 mr-1.5 tabular-nums">{resumeTarget.item.label}</span>
                )}
                {resumeTarget.item.title}
              </span>
              <ChevronRight size={15} className="shrink-0 ml-auto text-gray-400 group-hover:text-primary-700" aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>

      {/* 필터 + 모두 펼치기/접기 */}
      <div className="mt-3 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="보기">
          {filterButtons.map(({ key, label, count }) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`inline-flex items-center gap-1.5 h-8 sm:h-9 px-3 rounded-full border text-xs sm:text-sm font-medium transition-colors ${
                filter === key
                  ? 'border-primary-600 bg-primary-light text-primary-700'
                  : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400'
              }`}
            >
              {key === 'star' && <Star size={12} fill={filter === key ? 'currentColor' : 'none'} aria-hidden="true" />}
              {key === 'bookmark' && (
                <Bookmark size={12} fill={filter === key ? 'currentColor' : 'none'} aria-hidden="true" />
              )}
              {label}
              {typeof count === 'number' && (
                <span className={`text-[11px] tabular-nums ${filter === key ? 'text-primary-700/80' : 'text-gray-500'}`}>
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>

        {!isFiltered && visibleChapters.length > 1 && (
          <button
            type="button"
            onClick={toggleAllChapters}
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-btn text-xs font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors"
          >
            {allVisibleOpen ? (
              <>
                <ChevronsDownUp size={14} aria-hidden="true" />
                모두 접기
              </>
            ) : (
              <>
                <ChevronsUpDown size={14} aria-hidden="true" />
                모두 펼치기
              </>
            )}
          </button>
        )}
      </div>

      {/* 현재 책 제목 즉시 필터 */}
      <div className="mt-2.5 relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
        <input
          type="search"
          value={titleQuery}
          onChange={(e) => setTitleQuery(e.target.value)}
          placeholder="이 책 목차 제목 빠르게 거르기 (예: 내진, 좌굴, 필댐)"
          aria-label="이 책 목차 제목 빠르게 거르기"
          className="w-full h-9 pl-9 pr-8 rounded-btn border border-gray-200 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary/20"
        />
        {titleQuery && (
          <button
            type="button"
            onClick={() => setTitleQuery('')}
            aria-label="제목 필터 지우기"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700"
          >
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-status-error-ink">
          {error}
        </p>
      )}

      {visibleChapters.length === 0 ? (
        <div className="mt-4 rounded-card border border-gray-200 bg-white px-5 py-8 text-center">
          <p className="font-semibold text-gray-900">
            {titleWords.length > 0
              ? `'${titleQuery.trim()}'에 맞는 항목이 없습니다.`
              : filter === 'unread'
                ? '이 책의 모든 항목을 읽었습니다.'
                : filter === 'bookmark'
                  ? '다시 볼 문제로 표시한 항목이 아직 없습니다.'
                  : '표시할 항목이 없습니다.'}
          </p>
          <p className="mt-1 text-sm text-gray-600">
            {filter === 'bookmark'
              ? '목차나 학습 화면의 책갈피 아이콘을 눌러 취약 문제를 모아 보세요.'
              : '필터를 바꾸거나 전체 목차로 돌아가 보세요.'}
          </p>
          {(filter !== 'all' || titleWords.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setFilter('all')
                setTitleQuery('')
              }}
              className="mt-3 text-sm font-semibold text-primary-700 hover:underline"
            >
              전체 목차 보기
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          {visibleChapters.map(({ ch, all, items }) => {
            const chapterRead = all.filter((l) => read.has(l.anchor)).length
            const done = chapterRead === all.length
            const isOpen = isFiltered || openChapters.has(ch.num)
            return (
              <div key={ch.num} className="rounded-card border border-gray-200 bg-white overflow-hidden">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => {
                    if (!isFiltered) toggleChapterOpen(ch.num)
                  }}
                  className="w-full flex items-center gap-3 px-4 sm:px-5 py-3.5 text-left hover:bg-gray-50/70 transition-colors"
                >
                  <span
                    className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center ${
                      done ? 'bg-status-success text-white' : 'border border-gray-300 bg-white'
                    }`}
                    aria-hidden="true"
                  >
                    {done && <Check size={14} strokeWidth={3} />}
                  </span>
                  <span className="flex-1 min-w-0 font-bold text-gray-900">{ch.title}</span>
                  <span className="flex items-center gap-2 shrink-0 text-sm text-gray-600 tabular-nums">
                    <span className={done ? 'font-semibold text-status-success-ink' : ''}>
                      {chapterRead}/{all.length}
                      <span className="sr-only"> 읽음</span>
                    </span>
                    <ChevronRight
                      size={16}
                      className={`transition-transform ${isOpen ? 'rotate-90' : ''}`}
                      aria-hidden="true"
                    />
                  </span>
                </button>

                {isOpen && (
                  <>
                    <div className="border-t border-gray-200 px-4 sm:px-5 py-2 flex items-center justify-between gap-2 bg-gray-50/50">
                      <span className="text-xs text-gray-500">
                        {isFiltered ? `${items.length}건 표시 중` : `총 ${all.length}문항`}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleRead(all.map((l) => l.anchor), !done)}
                        className="text-[13px] font-medium text-primary-700 hover:underline"
                      >
                        {done ? '이 장 읽음 표시 모두 지우기' : '이 장 모두 읽음으로 표시'}
                      </button>
                    </div>

                    <ul className="border-t border-gray-200 divide-y divide-gray-200">
                      {items.map((l) => {
                        const isRead = read.has(l.anchor)
                        const isBookmarked = bookmarked.has(l.anchor)
                        const isRecent = lastVisited?.anchor === l.anchor
                        return (
                          <li
                            key={l.anchor}
                            className={`flex items-stretch ${isRecent ? 'bg-primary-light/35' : ''}`}
                          >
                            <label className="flex items-center pl-4 sm:pl-5 pr-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isRead}
                                onChange={(e) => toggleRead([l.anchor], e.target.checked)}
                                className="w-5 h-5 rounded border-gray-400 accent-[#3f8f55] cursor-pointer"
                              />
                              <span className="sr-only">{l.title} 읽음</span>
                            </label>
                            <Link
                              href={`/notes/${bookId}/${encodeURIComponent(l.anchor)}`}
                              onClick={rememberScroll}
                              className="flex-1 min-w-0 flex items-center gap-2.5 sm:gap-3 pl-1.5 pr-2 py-3 hover:bg-gray-100/80 transition-colors"
                            >
                              {l.label && (
                                <span className="shrink-0 w-12 sm:w-14 text-xs font-medium text-gray-600 tabular-nums">
                                  {l.label}
                                </span>
                              )}
                              <span
                                className={`flex-1 min-w-0 text-[15px] leading-snug ${
                                  isRead ? 'text-gray-500' : 'text-gray-900'
                                }`}
                              >
                                {l.title}
                                {isRecent && (
                                  <span className="ml-1.5 inline-block align-middle px-1.5 py-0.5 rounded bg-primary-light text-[11px] font-semibold text-primary-700">
                                    최근
                                  </span>
                                )}
                              </span>
                              {l.stars > 0 && (
                                <span
                                  className="inline-flex items-center gap-0.5 text-accent-amber-ink shrink-0"
                                  aria-label={`빈출 ${l.stars}단계`}
                                >
                                  {Array.from({ length: l.stars }, (_, k) => (
                                    <Star key={k} size={12} fill="currentColor" aria-hidden="true" />
                                  ))}
                                </span>
                              )}
                            </Link>
                            <button
                              type="button"
                              onClick={() => toggleBookmark(l.anchor)}
                              aria-pressed={isBookmarked}
                              aria-label={isBookmarked ? `${l.title} 다시 보기 해제` : `${l.title} 다시 보기 표시`}
                              title={isBookmarked ? '다시 보기 해제' : '다시 볼 문제 표시'}
                              className={`px-3 sm:px-3.5 flex items-center justify-center transition-colors ${
                                isBookmarked
                                  ? 'text-primary-600 hover:text-primary-700'
                                  : 'text-gray-300 hover:text-gray-500'
                              }`}
                            >
                              <Bookmark size={16} fill={isBookmarked ? 'currentColor' : 'none'} aria-hidden="true" />
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
