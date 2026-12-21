'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Eye,
  EyeOff,
  List,
  MessageSquareText,
  Star,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { saveNoteBookmark, saveNotesRead } from './read-client'
import { loadFontSize, saveFontSize, saveLastVisited, type NoteFontSize } from './notes-session'
import type { ChapterLink, NoteChapterRow, NoteLectureFull, NoteLectureItem } from '@/lib/notes/queries'

interface Neighbor {
  anchor: string
  title: string
  label: string
}

interface Props {
  bookId: string
  bookShortTitle: string
  lecture: NoteLectureFull
  chapter: NoteChapterRow | null
  chapterLectures: NoteLectureItem[]
  chapterIndex: number
  allChapters: ChapterLink[]
  prevChapter: ChapterLink | null
  nextChapter: ChapterLink | null
  prev: Neighbor | null
  next: Neighbor | null
  initialRead: boolean
  initialBookmarked: boolean
  /** 현재 장 안에서 이미 읽은 항목들(사이드바·드로어 표시용) */
  chapterReadAnchors: string[]
  chapterBookmarkedAnchors: string[]
  /** 되돌아가기 링크(목차 또는 검색 결과) */
  backHref: string
  backLabel: string
  askHref: string
}

const FONT_LABELS: Record<NoteFontSize, string> = { sm: '작게', md: '보통', lg: '크게' }
const NEXT_FONT: Record<NoteFontSize, NoteFontSize> = { sm: 'md', md: 'lg', lg: 'sm' }

/**
 * 본문 HTML 가공:
 *  - 토목구조 교차 참조(`[강의노트 X-Y]`)를 클릭 가능한 링크로 바꾼다.
 *  - 각 h3 에 점프용 id 를 부여하고 소제목 목록을 뽑는다.
 */
function prepareLectureHtml(rawHtml: string, bookId: string) {
  const headings: Array<{ id: string; text: string }> = []
  let idx = 0
  let html = rawHtml.replace(/<h3>([\s\S]*?)<\/h3>/gi, (_, inner: string) => {
    const id = `sec-${idx++}`
    const text = inner.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
    if (text) headings.push({ id, text })
    return `<h3 id="${id}">${inner}</h3>`
  })
  if (bookId === 'struct') {
    html = html.replace(
      /\[강의노트\s+(\d+)-(\d+)\]/g,
      '<a href="/notes/struct/q-$1-$2" class="note-xref">강의노트 $1-$2 ↗</a>'
    )
  }
  return { html, headings }
}

export function NoteLectureClient({
  bookId,
  bookShortTitle,
  lecture,
  chapter,
  chapterLectures,
  chapterIndex,
  allChapters,
  prevChapter,
  nextChapter,
  prev,
  next,
  initialRead,
  initialBookmarked,
  chapterReadAnchors,
  chapterBookmarkedAnchors,
  backHref,
  backLabel,
  askHref,
}: Props) {
  const router = useRouter()
  const bodyRef = useRef<HTMLDivElement>(null)
  const activeSidebarItemRef = useRef<HTMLAnchorElement>(null)

  const [read, setRead] = useState(initialRead)
  const [readBusy, setReadBusy] = useState(false)
  const [bookmarked, setBookmarked] = useState(initialBookmarked)
  const [bookmarkBusy, setBookmarkBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const [fontSize, setFontSize] = useState<NoteFontSize>('md')
  const [recallMode, setRecallMode] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [showTop, setShowTop] = useState(false)

  const [lightbox, setLightbox] = useState<{ src: string; caption: string } | null>(null)
  const [zoomed, setZoomed] = useState(false)

  const [readSet, setReadSet] = useState<Set<string>>(() => new Set(chapterReadAnchors))
  const [bookmarkSet, setBookmarkSet] = useState<Set<string>>(() => new Set(chapterBookmarkedAnchors))

  const { html: preparedHtml, headings } = useMemo(
    () => prepareLectureHtml(lecture.html, bookId),
    [lecture.html, bookId]
  )

  // 마지막 본 항목 기록 + 글꼴 크기 불러오기
  useEffect(() => {
    saveLastVisited(bookId, {
      anchor: lecture.anchor,
      label: lecture.label,
      title: lecture.title,
      chapterNum: lecture.chapter_num,
    })
    setFontSize(loadFontSize())
  }, [bookId, lecture.anchor, lecture.label, lecture.title, lecture.chapter_num])

  // 맨 위로 버튼 표시 감지
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 420)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Lightbox 열려 있을 때 배경 스크롤 잠금
  useEffect(() => {
    if (!lightbox) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [lightbox])

  // 드로어가 열릴 때 현재 항목으로 스크롤
  useEffect(() => {
    if (drawerOpen) {
      requestAnimationFrame(() => {
        activeSidebarItemRef.current?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
      })
    }
  }, [drawerOpen])

  // 암기 모드: 각 h3 아래의 형제 노드를 접고, h3 클릭 시 해당 절만 펼치거나 숨긴다.
  useEffect(() => {
    const root = bodyRef.current
    if (!root) return
    const h3s = Array.from(root.querySelectorAll('h3'))
    if (!recallMode) {
      h3s.forEach((h) => h.removeAttribute('data-recall-heading'))
      root.querySelectorAll('[data-recall-hidden]').forEach((el) => el.removeAttribute('data-recall-hidden'))
      return
    }

    const sectionMap = new Map<HTMLElement, HTMLElement[]>()
    for (const h of h3s) {
      h.setAttribute('data-recall-heading', 'closed')
      const nodes: HTMLElement[] = []
      let sib = h.nextElementSibling as HTMLElement | null
      while (sib && sib.tagName !== 'H3' && !sib.classList.contains('part')) {
        sib.setAttribute('data-recall-hidden', 'true')
        nodes.push(sib)
        sib = sib.nextElementSibling as HTMLElement | null
      }
      sectionMap.set(h, nodes)
    }

    const onHeadingClick = (e: Event) => {
      const target = (e.target as HTMLElement)?.closest('h3[data-recall-heading]') as HTMLElement | null
      if (!target) return
      const nodes = sectionMap.get(target)
      if (!nodes) return
      const isOpen = target.getAttribute('data-recall-heading') === 'open'
      target.setAttribute('data-recall-heading', isOpen ? 'closed' : 'open')
      for (const n of nodes) {
        if (isOpen) n.setAttribute('data-recall-hidden', 'true')
        else n.removeAttribute('data-recall-hidden')
      }
    }

    root.addEventListener('click', onHeadingClick)
    return () => root.removeEventListener('click', onHeadingClick)
  }, [recallMode, preparedHtml])

  // 본문 클릭 위임: 그림 클릭 → Lightbox 확대, 교차참조 링크 → 클라이언트 이동
  function handleBodyClick(e: React.MouseEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement
    const img = target.closest('img')
    if (img && img.src) {
      const fig = img.closest('.fig')
      const caption = fig?.querySelector('.fcap')?.textContent?.trim() ?? ''
      setZoomed(false)
      setLightbox({ src: img.src, caption })
      return
    }
    const xref = target.closest('a.note-xref') as HTMLAnchorElement | null
    if (xref) {
      const href = xref.getAttribute('href')
      if (href && href.startsWith('/notes/')) {
        e.preventDefault()
        router.push(href)
      }
    }
  }

  const toggleRead = useCallback(
    async (forceNext?: boolean) => {
      if (readBusy) return
      const nextVal = typeof forceNext === 'boolean' ? forceNext : !read
      setReadBusy(true)
      setActionError(null)
      setRead(nextVal)
      setReadSet((prev) => {
        const copy = new Set(prev)
        if (nextVal) copy.add(lecture.anchor)
        else copy.delete(lecture.anchor)
        return copy
      })
      try {
        await saveNotesRead(bookId, [lecture.anchor], nextVal)
      } catch (e) {
        setRead(!nextVal)
        setReadSet((prev) => {
          const copy = new Set(prev)
          if (!nextVal) copy.add(lecture.anchor)
          else copy.delete(lecture.anchor)
          return copy
        })
        setActionError((e as Error).message)
      } finally {
        setReadBusy(false)
      }
    },
    [bookId, lecture.anchor, read, readBusy]
  )

  const handleReadAndNext = useCallback(async () => {
    if (!next) return
    if (!read && !readBusy) {
      setRead(true)
      saveNotesRead(bookId, [lecture.anchor], true).catch(() => {})
    }
    router.push(`/notes/${bookId}/${encodeURIComponent(next.anchor)}`)
  }, [bookId, lecture.anchor, next, read, readBusy, router])

  const toggleBookmark = useCallback(async () => {
    if (bookmarkBusy) return
    const nextVal = !bookmarked
    setBookmarkBusy(true)
    setActionError(null)
    setBookmarked(nextVal)
    setBookmarkSet((prev) => {
      const copy = new Set(prev)
      if (nextVal) copy.add(lecture.anchor)
      else copy.delete(lecture.anchor)
      return copy
    })
    try {
      await saveNoteBookmark(bookId, lecture.anchor, nextVal)
    } catch (e) {
      setBookmarked(!nextVal)
      setBookmarkSet((prev) => {
        const copy = new Set(prev)
        if (!nextVal) copy.add(lecture.anchor)
        else copy.delete(lecture.anchor)
        return copy
      })
      setActionError((e as Error).message)
    } finally {
      setBookmarkBusy(false)
    }
  }, [bookId, bookmarkBusy, bookmarked, lecture.anchor])

  function cycleFontSize() {
    const nextSize = NEXT_FONT[fontSize]
    setFontSize(nextSize)
    saveFontSize(nextSize)
  }

  function scrollToHeading(id: string) {
    const el = document.getElementById(id)
    if (!el) return
    const y = el.getBoundingClientRect().top + window.scrollY - 76
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' })
  }

  // PC 키보드 단축키: ←/→ 이전·다음 문제, R 읽음 토글, M 암기 모드, B 목차 복귀, Esc 닫기
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      if (e.key === 'Escape') {
        if (lightbox) setLightbox(null)
        else if (drawerOpen) setDrawerOpen(false)
        return
      }
      if (lightbox || drawerOpen) return

      if (e.key === 'ArrowLeft' && prev) {
        e.preventDefault()
        router.push(`/notes/${bookId}/${encodeURIComponent(prev.anchor)}`)
      } else if (e.key === 'ArrowRight' && next) {
        e.preventDefault()
        router.push(`/notes/${bookId}/${encodeURIComponent(next.anchor)}`)
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault()
        toggleRead()
      } else if (e.key === 'm' || e.key === 'M') {
        if (headings.length > 0) {
          e.preventDefault()
          setRecallMode((v) => !v)
        }
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault()
        router.push(backHref)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [backHref, bookId, drawerOpen, headings.length, lightbox, next, prev, router, toggleRead])

  // 사이드바(PC) & 슬라이드 드로어(모바일) 공용 장 내 목차 컴포넌트
  const chapterTocPanel = (
    <div className="flex flex-col h-full">
      {/* 장 빠른 이동 선택 + 이전장/다음장 */}
      <div className="space-y-2 pb-3 border-b border-gray-200">
        <label className="block">
          <span className="sr-only">장 이동</span>
          <select
            value={chapter?.num ?? ''}
            onChange={(e) => {
              const ch = allChapters.find((c) => c.num === Number(e.target.value))
              if (ch) {
                setDrawerOpen(false)
                router.push(`/notes/${bookId}/${encodeURIComponent(ch.firstAnchor)}`)
              }
            }}
            className="w-full h-9 px-2.5 rounded-btn border border-gray-300 bg-white text-xs font-semibold text-gray-900 focus:outline-none focus:border-primary-600"
          >
            {allChapters.map((c) => (
              <option key={c.num} value={c.num}>
                {c.title} ({c.count})
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          {prevChapter ? (
            <Link
              href={`/notes/${bookId}/${encodeURIComponent(prevChapter.firstAnchor)}`}
              onClick={() => setDrawerOpen(false)}
              className="flex items-center justify-center gap-1 h-8 px-2 rounded-btn border border-gray-200 bg-white text-xs font-medium text-gray-700 hover:border-primary-600 hover:text-primary-700 transition-colors"
            >
              <ChevronLeft size={14} aria-hidden="true" />
              이전 장
            </Link>
          ) : (
            <span className="flex items-center justify-center h-8 rounded-btn border border-gray-100 text-xs text-gray-400">
              첫 장
            </span>
          )}
          {nextChapter ? (
            <Link
              href={`/notes/${bookId}/${encodeURIComponent(nextChapter.firstAnchor)}`}
              onClick={() => setDrawerOpen(false)}
              className="flex items-center justify-center gap-1 h-8 px-2 rounded-btn border border-gray-200 bg-white text-xs font-medium text-gray-700 hover:border-primary-600 hover:text-primary-700 transition-colors"
            >
              다음 장
              <ChevronRight size={14} aria-hidden="true" />
            </Link>
          ) : (
            <span className="flex items-center justify-center h-8 rounded-btn border border-gray-100 text-xs text-gray-400">
              마지막 장
            </span>
          )}
        </div>
      </div>

      {/* 현재 장 문항 목록 */}
      <nav aria-label="이 장의 목차" className="flex-1 overflow-y-auto pt-2.5 space-y-0.5 pr-1">
        {chapterLectures.map((item) => {
          const isCurrent = item.anchor === lecture.anchor
          const isItemRead = readSet.has(item.anchor)
          const isItemBookmarked = bookmarkSet.has(item.anchor)
          return (
            <Link
              key={item.anchor}
              ref={isCurrent ? activeSidebarItemRef : undefined}
              href={`/notes/${bookId}/${encodeURIComponent(item.anchor)}`}
              onClick={() => setDrawerOpen(false)}
              aria-current={isCurrent ? 'page' : undefined}
              className={`flex items-start gap-2 rounded-btn px-2.5 py-2 text-[13px] leading-snug transition-colors ${
                isCurrent
                  ? 'bg-primary-light text-primary-700 font-semibold'
                  : isItemRead
                    ? 'text-gray-500 hover:bg-gray-100'
                    : 'text-gray-800 hover:bg-gray-100'
              }`}
            >
              <span
                className={`mt-0.5 w-4 h-4 rounded-full shrink-0 flex items-center justify-center ${
                  isItemRead ? 'bg-status-success text-white' : 'border border-gray-300 bg-white'
                }`}
                aria-hidden="true"
              >
                {isItemRead && <Check size={10} strokeWidth={3} />}
              </span>
              <span className="min-w-0 flex-1">
                {item.label && <span className="text-[11px] opacity-75 mr-1 tabular-nums">{item.label}</span>}
                <span>{item.title}</span>
              </span>
              {isItemBookmarked && (
                <Bookmark size={12} fill="currentColor" className="mt-0.5 shrink-0 text-primary-600" aria-hidden="true" />
              )}
            </Link>
          )
        })}
      </nav>
    </div>
  )

  return (
    <>
      {/* ── 상단 스티키 학습 바 (모바일·PC 공통, 스크롤해도 항상 손닿음) ── */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-gray-200 px-3 sm:px-6">
        <div className="max-w-[1180px] mx-auto h-12 flex items-center gap-2">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-btn border border-gray-200 bg-white text-xs sm:text-[13px] font-semibold text-gray-800 hover:border-primary-600 hover:text-primary-700 transition-colors shrink-0"
          >
            <ChevronLeft size={15} aria-hidden="true" />
            {backLabel}
          </Link>

          <div className="min-w-0 flex-1 flex items-center gap-1.5 text-xs sm:text-[13px] text-gray-600">
            <span className="hidden sm:inline font-medium text-gray-800 shrink-0">{bookShortTitle}</span>
            {chapter && (
              <>
                <span className="hidden sm:inline text-gray-400" aria-hidden="true">›</span>
                <span className="truncate">{chapter.title}</span>
              </>
            )}
            {chapterIndex > 0 && (
              <span className="shrink-0 text-[11px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 tabular-nums">
                {chapterIndex}/{chapterLectures.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* 장 목차 드로어 버튼 (lg 미만 — iPad 가로 이상에서는 왼쪽에 상시 표시) */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden inline-flex items-center gap-1 h-8 px-2.5 rounded-btn border border-gray-200 bg-white text-xs font-medium text-gray-700 hover:border-primary-600 hover:text-primary-700"
              aria-label="이 장 목차 및 장 이동 열기"
            >
              <List size={14} aria-hidden="true" />
              <span className="hidden min-[420px]:inline">장 목차</span>
            </button>

            {/* 암기 모드 토글 (소제목 h3 가 있을 때) */}
            {headings.length > 0 && (
              <button
                type="button"
                onClick={() => setRecallMode((v) => !v)}
                aria-pressed={recallMode}
                title="암기 모드: 소제목만 남기고 답안을 가립니다 (단축키 M)"
                className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-btn border text-xs font-medium transition-colors ${
                  recallMode
                    ? 'border-primary-600 bg-primary-light text-primary-700 font-semibold'
                    : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'
                }`}
              >
                {recallMode ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                <span className="hidden sm:inline">암기</span>
              </button>
            )}

            {/* 글자 크기 토글 */}
            <button
              type="button"
              onClick={cycleFontSize}
              title={`글자 크기: ${FONT_LABELS[fontSize]} (누르면 변경)`}
              aria-label={`글자 크기 변경 (현재 ${FONT_LABELS[fontSize]})`}
              className="inline-flex items-center gap-1 h-8 px-2 rounded-btn border border-gray-200 bg-white text-xs font-medium text-gray-700 hover:border-gray-400"
            >
              <Type size={13} aria-hidden="true" />
              <span className="hidden md:inline">{FONT_LABELS[fontSize]}</span>
            </button>

            {/* 북마크(다시 보기) 토글 */}
            <button
              type="button"
              onClick={toggleBookmark}
              disabled={bookmarkBusy}
              aria-pressed={bookmarked}
              title={bookmarked ? '다시 보기 해제' : '다시 볼 문제로 표시'}
              aria-label={bookmarked ? '다시 보기 해제' : '다시 볼 문제로 표시'}
              className={`inline-flex items-center justify-center w-8 h-8 rounded-btn border transition-colors ${
                bookmarked
                  ? 'border-primary-600 bg-primary-light text-primary-700'
                  : 'border-gray-200 bg-white text-gray-600 hover:border-gray-400'
              }`}
            >
              <Bookmark size={15} fill={bookmarked ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* ── 본문 영역 (iPad 가로 lg 이상: 좌측 장 목차 사이드바 + 우측 본문) ── */}
      <div className="max-w-[1220px] mx-auto px-4 sm:px-6 py-5 sm:py-7 lg:grid lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)] lg:gap-5 xl:gap-6">
        <aside className="hidden lg:block">
          <div className="sticky top-16 max-h-[calc(100dvh-5.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex flex-col rounded-card border border-gray-200 bg-white p-3.5">
            {chapterTocPanel}
          </div>
        </aside>

        <article className="min-w-0 max-w-[860px] mx-auto lg:mx-0 w-full">
          <div className="rounded-card border border-gray-200 bg-white">
            <header className="px-5 sm:px-7 pt-5 sm:pt-6 pb-5 border-b border-gray-200">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="flex items-center gap-2 text-sm text-gray-600">
                  {lecture.label && <span className="font-semibold tabular-nums">{lecture.label}</span>}
                  {lecture.stars > 0 && (
                    <span
                      className="inline-flex items-center gap-0.5 text-accent-amber-ink"
                      aria-label={`빈출 ${lecture.stars}단계`}
                    >
                      {Array.from({ length: lecture.stars }, (_, i) => (
                        <Star key={i} size={14} fill="currentColor" aria-hidden="true" />
                      ))}
                    </span>
                  )}
                </p>
                {read && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-success-light text-status-success-ink text-xs font-semibold">
                    <Check size={12} strokeWidth={3} aria-hidden="true" />
                    읽음
                  </span>
                )}
              </div>

              <h2 className="mt-1.5 text-xl sm:text-2xl font-bold text-gray-900 leading-snug">{lecture.title}</h2>

              {lecture.exam_refs && (
                <p className="mt-3 px-3 py-2 rounded-btn bg-accent-teal-light text-[13px] leading-relaxed text-accent-teal-ink">
                  <span className="font-bold">기출</span> {lecture.exam_refs}
                </p>
              )}

              {/* 소제목(h3) 빠른 점프 칩 — 소제목이 3개 이상일 때 */}
              {headings.length >= 3 && (
                <div className="mt-3.5 pt-3 border-t border-gray-100">
                  <p className="text-[11px] font-semibold text-gray-500 mb-1.5">바로 이동</p>
                  <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                    {headings.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => scrollToHeading(h.id)}
                        className="shrink-0 px-2.5 py-1 rounded-full bg-surface-soft border border-gray-200 text-xs font-medium text-gray-700 hover:border-primary-600 hover:text-primary-700 transition-colors"
                      >
                        {h.text}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {recallMode && (
                <p className="mt-3 px-3 py-2 rounded-btn bg-primary-light/70 text-xs text-primary-700 font-medium">
                  암기 모드 켜짐 — 각 소제목을 눌러 답안을 하나씩 확인하세요. (그림도 눌러 확대할 수 있습니다)
                </p>
              )}
            </header>

            {/* 본문 (허용한 태그·속성만 정제된 HTML) */}
            <div
              ref={bodyRef}
              data-font={fontSize}
              onClick={handleBodyClick}
              className="note-body px-5 sm:px-7 py-6"
              dangerouslySetInnerHTML={{ __html: preparedHtml }}
            />

            {/* 하단 학습 액션 바 */}
            <div className="px-5 sm:px-7 py-4 border-t border-gray-200 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-wrap">
                {next && !read ? (
                  <button
                    type="button"
                    onClick={handleReadAndNext}
                    className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-btn bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700 transition-colors w-full sm:w-auto"
                  >
                    <Check size={16} strokeWidth={2.5} aria-hidden="true" />
                    읽음 표시하고 다음 문제
                    <ArrowRight size={15} aria-hidden="true" />
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => toggleRead()}
                  aria-pressed={read}
                  disabled={readBusy}
                  className={`inline-flex items-center justify-center gap-2 h-10 px-4 rounded-btn border text-sm font-semibold transition-colors w-full sm:w-auto ${
                    read
                      ? 'border-status-success bg-status-success-light text-status-success-ink'
                      : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-100'
                  }`}
                >
                  {read ? <Check size={16} strokeWidth={3} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
                  {read ? '읽음 완료' : '읽음으로 표시'}
                </button>

                <button
                  type="button"
                  onClick={toggleBookmark}
                  aria-pressed={bookmarked}
                  disabled={bookmarkBusy}
                  className={`inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-btn border text-sm font-medium transition-colors w-full sm:w-auto ${
                    bookmarked
                      ? 'border-primary-600 bg-primary-light text-primary-700 font-semibold'
                      : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  <Bookmark size={15} fill={bookmarked ? 'currentColor' : 'none'} aria-hidden="true" />
                  {bookmarked ? '다시 보기 표시됨' : '다시 보기'}
                </button>

                <Link href={askHref} className="w-full sm:w-auto sm:ml-auto">
                  <Button variant="secondary" icon={<MessageSquareText size={16} />} className="w-full sm:w-auto">
                    AI에게 질문
                  </Button>
                </Link>
              </div>

              {actionError && (
                <p role="alert" className="text-sm text-status-error-ink">
                  {actionError}
                </p>
              )}
            </div>
          </div>

          {/* 이전 · 다음 문제 */}
          <nav aria-label="이전·다음 문제" className="mt-4 grid grid-cols-2 gap-3">
            {prev ? (
              <Link
                href={`/notes/${bookId}/${encodeURIComponent(prev.anchor)}`}
                prefetch={true}
                className="flex items-center gap-2 px-3.5 sm:px-4 py-3 rounded-card border border-gray-200 bg-white hover:border-primary-600 transition-colors min-w-0"
              >
                <ArrowLeft size={16} className="shrink-0 text-gray-500" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-xs text-gray-600">이전 문제</span>
                  <span className="block text-sm font-medium text-gray-900 truncate">{prev.title}</span>
                </span>
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link
                href={`/notes/${bookId}/${encodeURIComponent(next.anchor)}`}
                prefetch={true}
                className="flex items-center justify-end gap-2 px-3.5 sm:px-4 py-3 rounded-card border border-gray-200 bg-white hover:border-primary-600 transition-colors text-right min-w-0"
              >
                <span className="min-w-0">
                  <span className="block text-xs text-gray-600">다음 문제</span>
                  <span className="block text-sm font-medium text-gray-900 truncate">{next.title}</span>
                </span>
                <ArrowRight size={16} className="shrink-0 text-gray-500" aria-hidden="true" />
              </Link>
            ) : (
              <span />
            )}
          </nav>

          {/* 이전 장 · 다음 장 바로가기 */}
          {(prevChapter || nextChapter) && (
            <nav aria-label="이전·다음 장" className="mt-2.5 grid grid-cols-2 gap-3">
              {prevChapter ? (
                <Link
                  href={`/notes/${bookId}/${encodeURIComponent(prevChapter.firstAnchor)}`}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-btn border border-gray-200 bg-surface-soft hover:bg-white hover:border-primary-600 transition-colors text-xs text-gray-700 min-w-0"
                >
                  <ChevronLeft size={14} className="shrink-0 text-gray-500" aria-hidden="true" />
                  <span className="truncate">
                    <span className="text-gray-500 mr-1">이전 장</span>
                    <span className="font-medium text-gray-900">{prevChapter.title}</span>
                  </span>
                </Link>
              ) : (
                <span />
              )}
              {nextChapter ? (
                <Link
                  href={`/notes/${bookId}/${encodeURIComponent(nextChapter.firstAnchor)}`}
                  className="flex items-center justify-end gap-1.5 px-3.5 py-2.5 rounded-btn border border-gray-200 bg-surface-soft hover:bg-white hover:border-primary-600 transition-colors text-xs text-gray-700 text-right min-w-0"
                >
                  <span className="truncate">
                    <span className="text-gray-500 mr-1">다음 장</span>
                    <span className="font-medium text-gray-900">{nextChapter.title}</span>
                  </span>
                  <ChevronRight size={14} className="shrink-0 text-gray-500" aria-hidden="true" />
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}

          {/* PC 단축키 안내 */}
          <p className="hidden md:block mt-4 text-center text-xs text-gray-400">
            단축키: ←/→ 이전·다음 문제 · R 읽음 표시 · M 암기 모드 · B 목차로
          </p>
        </article>
      </div>

      {/* ── 맨 위로 플로팅 버튼 ── */}
      {showTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="맨 위로 이동"
          className="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-20 w-10 h-10 rounded-full border border-gray-300 bg-white/95 shadow-md flex items-center justify-center text-gray-700 hover:border-primary-600 hover:text-primary-700 transition-colors"
        >
          <ArrowUp size={18} aria-hidden="true" />
        </button>
      )}

      {/* ── 모바일/태블릿 장 목차 슬라이드 드로어 ── */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex" role="dialog" aria-modal="true" aria-label="장 목차">
          <div className="fixed inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
          <div className="relative ml-auto w-[84vw] max-w-[340px] h-full bg-white shadow-xl flex flex-col p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pr-[max(1rem,env(safe-area-inset-right))]">
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-gray-200">
              <div className="min-w-0">
                <p className="text-xs text-gray-500">{bookShortTitle}</p>
                <p className="text-sm font-bold text-gray-900 truncate">{chapter?.title ?? '목차'}</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="장 목차 닫기"
                className="w-8 h-8 rounded-btn flex items-center justify-center text-gray-600 hover:bg-gray-100"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 min-h-0">{chapterTocPanel}</div>
          </div>
        </div>
      )}

      {/* ── 그림 확대 Lightbox ── */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex flex-col items-center justify-center px-3 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          role="dialog"
          aria-modal="true"
          aria-label="그림 확대 보기"
          onClick={() => setLightbox(null)}
        >
          <div className="w-full max-w-[1100px] max-h-full flex flex-col items-center justify-center gap-3">
            <div
              className={`w-full min-h-0 flex ${
                zoomed ? 'max-h-[74dvh] overflow-auto' : 'justify-center items-center'
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightbox.src}
                alt={lightbox.caption}
                onClick={(e) => {
                  e.stopPropagation()
                  setZoomed((z) => !z)
                }}
                className={`rounded-lg bg-white p-2 shadow-2xl transition-all ${
                  zoomed
                    ? 'max-w-none w-[180vw] sm:w-[1300px] m-auto cursor-zoom-out'
                    : 'max-w-full max-h-[72dvh] object-contain cursor-zoom-in'
                }`}
              />
            </div>

            {lightbox.caption && (
              <p
                className="text-center text-xs sm:text-sm text-white/90 max-w-[720px] leading-relaxed shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                {lightbox.caption}
              </p>
            )}

            <div
              className="flex items-center justify-center gap-2.5 pt-1 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                className="inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-full bg-white/15 border border-white/25 text-white text-sm font-semibold hover:bg-white/25 active:scale-95 transition"
              >
                {zoomed ? <ZoomOut size={16} aria-hidden="true" /> : <ZoomIn size={16} aria-hidden="true" />}
                {zoomed ? '원래 크기' : '2배 확대'}
              </button>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="닫기"
                className="inline-flex items-center justify-center gap-1.5 h-11 min-w-[112px] px-5 rounded-full bg-white text-gray-900 text-sm font-bold shadow-lg hover:bg-gray-100 active:scale-95 transition"
              >
                <X size={18} aria-hidden="true" />
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
