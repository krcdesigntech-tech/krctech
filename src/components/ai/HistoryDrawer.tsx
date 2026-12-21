'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { History, Search, X } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'

interface Item {
  id: string
  question: string
  status: 'success' | 'empty' | 'error'
  created_at: string
}

interface Props {
  open: boolean
  onClose: () => void
  /** 기록을 고르면 호출된다(받았던 답변을 다시 연다) */
  onSelect: (id: string) => void
  /** 방금 보고 있는 기록(강조 표시) */
  activeId?: string | null
}

const DAY_MS = 24 * 60 * 60 * 1000

function dayLabel(iso: string): string {
  const d = new Date(iso)
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((startOf(new Date()) - startOf(d)) / DAY_MS)
  if (diff === 0) return '오늘'
  if (diff === 1) return '어제'
  return d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })
}

/**
 * 내 질문 기록 — 화면 왼쪽에서 밀려 나오는 패널.
 * 열 때마다 최근 30일 기록을 새로 읽는다(방금 한 질문도 보이도록).
 */
export function HistoryDrawer({ open, onClose, onSelect, activeId }: Props) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const closeRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setError(null)
    fetch('/api/ask/history')
      .then(async (res) => {
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body.error || '기록을 불러오지 못했습니다.')
        if (!cancelled) setItems((body.items ?? []) as Item[])
      })
      .catch((e) => {
        if (!cancelled) setError((e as Error).message)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  // 열려 있는 동안: ESC 로 닫기, 뒤 화면 스크롤 잠금, 닫기 버튼에 초점.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = (items ?? []).filter((it) => !q || it.question.toLowerCase().includes(q))
    const out: Array<{ label: string; items: Item[] }> = []
    for (const it of filtered) {
      const label = dayLabel(it.created_at)
      const last = out[out.length - 1]
      if (last && last.label === label) last.items.push(it)
      else out.push({ label, items: [it] })
    }
    return out
  }, [items, search])

  return (
    <div
      className={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`}
      aria-hidden={!open}
      // 닫혀 있을 때는 안의 버튼에 초점이 가지 않게 한다.
      {...(!open ? { inert: '' as unknown as boolean } : {})}
    >
      {/* 어두운 배경 — 누르면 닫힌다 */}
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/40 transition-opacity duration-200 ${open ? 'opacity-100' : 'opacity-0'}`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="내 질문 기록"
        className={`absolute inset-y-0 left-0 w-[88%] max-w-[380px] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] bg-white border-r border-gray-200 shadow-modal flex flex-col transition-transform duration-200 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <header className="flex items-center gap-2 px-4 h-14 border-b border-gray-200 shrink-0">
          <History size={18} className="text-primary-700" aria-hidden="true" />
          <h2 className="text-base font-bold text-gray-900">내 질문 기록</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="ml-auto p-2 -mr-2 rounded-btn text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition-colors"
          >
            <X size={18} />
          </button>
        </header>

        <div className="px-4 pt-3 pb-2 shrink-0">
          <label htmlFor="history-drawer-q" className="sr-only">
            질문에서 찾기
          </label>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input
              id="history-drawer-q"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="질문에서 찾기"
              className="w-full h-10 pl-9 pr-3 rounded-btn border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary/25"
            />
          </div>
          <p className="mt-2 text-xs text-gray-600">질문과 답변은 30일 동안 보관됩니다.</p>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-3">
          {error ? (
            <p role="alert" className="px-2 py-6 text-sm text-status-error-ink">
              {error}
            </p>
          ) : items === null ? (
            <p className="flex items-center gap-2 px-2 py-6 text-sm text-gray-600">
              <Spinner size="sm" /> 불러오는 중…
            </p>
          ) : items.length === 0 ? (
            <p className="px-2 py-6 text-sm text-gray-600">아직 질문 기록이 없습니다.</p>
          ) : groups.length === 0 ? (
            <p className="px-2 py-6 text-sm text-gray-600">찾는 질문이 없습니다.</p>
          ) : (
            groups.map((g) => (
              <section key={g.label} aria-label={g.label} className="mt-2">
                <h3 className="px-2 py-1.5 text-xs font-semibold text-gray-600">{g.label}</h3>
                <ul>
                  {g.items.map((it) => (
                    <li key={it.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelect(it.id)
                          onClose()
                        }}
                        aria-current={it.id === activeId ? 'true' : undefined}
                        className={`w-full text-left px-2.5 py-2.5 rounded-btn transition-colors ${
                          it.id === activeId ? 'bg-primary-light' : 'hover:bg-gray-100'
                        }`}
                      >
                        <span
                          className={`block text-sm line-clamp-2 ${
                            it.id === activeId ? 'font-semibold text-primary-700' : 'font-normal text-gray-900'
                          }`}
                        >
                          {it.question}
                        </span>
                        <span className="block mt-0.5 text-xs text-gray-600">
                          {new Date(it.created_at).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}
                          {it.status === 'empty' && ' · 근거 없음'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>

        <footer className="px-4 py-3 border-t border-gray-200 shrink-0">
          <Link href="/history" className="text-sm font-medium text-primary-700 hover:underline">
            기록 전체 보기 · 삭제
          </Link>
        </footer>
      </aside>
    </div>
  )
}
