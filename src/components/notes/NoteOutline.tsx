'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Check, ChevronRight, Star } from 'lucide-react'
import { saveNotesRead } from './read-client'
import type { NoteChapterRow, NoteLectureItem } from '@/lib/notes/queries'

interface Props {
  bookId: string
  bookTitle: string
  chapters: NoteChapterRow[]
  lectures: NoteLectureItem[]
  /** 이 계정이 읽었다고 표시한 항목 */
  initialRead: string[]
}

type Filter = 'all' | 'star' | 'unread'

const FILTERS: Array<[Filter, string]> = [
  ['all', '전체'],
  ['unread', '안 읽은 것'],
  ['star', '빈출'],
]

/**
 * 기술사노트 목차 — 항목마다 읽음 체크, 장·책 진도 표시.
 * 체크는 바로 화면에 반영하고 뒤에서 저장한다. 저장에 실패하면 되돌리고 알린다.
 */
export function NoteOutline({ bookId, bookTitle, chapters, lectures, initialRead }: Props) {
  const [read, setRead] = useState<Set<string>>(() => new Set(initialRead))
  const [filter, setFilter] = useState<Filter>('all')
  const [error, setError] = useState<string | null>(null)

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
  const percent = total ? Math.round((readCount / total) * 100) : 0

  async function toggle(anchors: string[], next: boolean) {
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

  return (
    <section aria-label="목차" className="mt-6">
      <h2 className="text-base font-bold text-gray-900">{bookTitle}</h2>

      {/* 책 진도 */}
      <div className="mt-3 rounded-card border border-gray-200 bg-white px-4 sm:px-5 py-3.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-medium text-gray-700">읽은 항목</span>
          <span className="text-sm font-semibold text-gray-900">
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
      </div>

      <div className="mt-3 flex items-center gap-2 flex-wrap" role="group" aria-label="보기">
        {FILTERS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border text-sm font-medium transition-colors ${
              filter === key
                ? 'border-primary-600 bg-primary-light text-primary-700'
                : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400'
            }`}
          >
            {key === 'star' && <Star size={13} fill={filter === key ? 'currentColor' : 'none'} aria-hidden="true" />}
            {label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-status-error-ink">
          {error}
        </p>
      )}

      <div className="mt-3 space-y-2.5">
        {chapters.map((ch, i) => {
          const all = byChapter.get(ch.num) ?? []
          if (!all.length) return null
          const chapterRead = all.filter((l) => read.has(l.anchor)).length
          const done = chapterRead === all.length
          const items = all.filter((l) =>
            filter === 'star' ? l.stars > 0 : filter === 'unread' ? !read.has(l.anchor) : true
          )
          if (!items.length) return null
          return (
            <details
              key={ch.num}
              open={i === 0 || filter !== 'all' || undefined}
              className="group rounded-card border border-gray-200 bg-white"
            >
              <summary className="flex items-center gap-3 px-4 sm:px-5 py-3.5 cursor-pointer list-none">
                <span
                  className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center ${
                    done ? 'bg-status-success text-white' : 'border border-gray-300 bg-white'
                  }`}
                  aria-hidden="true"
                >
                  {done && <Check size={14} strokeWidth={3} />}
                </span>
                <span className="flex-1 min-w-0 font-bold text-gray-900">{ch.title}</span>
                <span className="flex items-center gap-2 shrink-0 text-sm text-gray-600">
                  <span className={done ? 'font-semibold text-status-success-ink' : ''}>
                    {chapterRead}/{all.length}
                    <span className="sr-only"> 읽음</span>
                  </span>
                  <ChevronRight size={16} className="transition-transform group-open:rotate-90" aria-hidden="true" />
                </span>
              </summary>

              <div className="border-t border-gray-200 px-4 sm:px-5 py-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => toggle(all.map((l) => l.anchor), !done)}
                  className="text-[13px] font-medium text-primary-700 hover:underline"
                >
                  {done ? '이 장 읽음 표시 모두 지우기' : '이 장 모두 읽음으로 표시'}
                </button>
              </div>

              <ul className="border-t border-gray-200 divide-y divide-gray-200">
                {items.map((l) => {
                  const isRead = read.has(l.anchor)
                  return (
                    <li key={l.anchor} className="flex items-stretch">
                      <label className="flex items-center pl-4 sm:pl-5 pr-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isRead}
                          onChange={(e) => toggle([l.anchor], e.target.checked)}
                          className="w-5 h-5 rounded border-gray-400 accent-[#3f8f55] cursor-pointer"
                        />
                        <span className="sr-only">{l.title} 읽음</span>
                      </label>
                      <Link
                        href={`/notes/${bookId}/${encodeURIComponent(l.anchor)}`}
                        className="flex-1 min-w-0 flex items-center gap-3 pl-1.5 pr-4 sm:pr-5 py-3 hover:bg-gray-100 transition-colors"
                      >
                        {l.label && <span className="shrink-0 w-14 text-xs font-medium text-gray-600">{l.label}</span>}
                        <span className={`flex-1 min-w-0 text-[15px] ${isRead ? 'text-gray-500' : 'text-gray-900'}`}>
                          {l.title}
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
                    </li>
                  )
                })}
              </ul>
            </details>
          )
        })}
      </div>

      {filter === 'unread' && readCount === total && total > 0 && (
        <p className="mt-4 text-center text-sm text-gray-700">이 책의 모든 항목을 읽었습니다.</p>
      )}
    </section>
  )
}
