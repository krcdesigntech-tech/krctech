'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { MessageSquareText, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import type { HistoryItem } from '@/lib/ask/history'

interface Props {
  initialItems: HistoryItem[]
  loadFailed: boolean
  retentionDays: number
}

const DAY_MS = 24 * 60 * 60 * 1000

function dayLabel(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((startOf(today) - startOf(d)) / DAY_MS)
  if (diff === 0) return '오늘'
  if (diff === 1) return '어제'
  return d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })
}

export function HistoryList({ initialItems, loadFailed, retentionDays }: Props) {
  const [items, setItems] = useState(initialItems)
  const [search, setSearch] = useState('')
  const [confirmAll, setConfirmAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? items.filter((it) => it.question.toLowerCase().includes(q)) : items
  }, [items, search])

  // 날짜별로 묶는다(목록은 최신순으로 온다).
  const groups = useMemo(() => {
    const out: Array<{ label: string; items: HistoryItem[] }> = []
    for (const it of filtered) {
      const label = dayLabel(it.created_at)
      const last = out[out.length - 1]
      if (last && last.label === label) last.items.push(it)
      else out.push({ label, items: [it] })
    }
    return out
  }, [filtered])

  async function removeOne(id: string) {
    setError(null)
    const before = items
    setItems((prev) => prev.filter((it) => it.id !== id))
    try {
      const res = await fetch(`/api/ask/history/${id}`, { method: 'DELETE' })
      if (!res.ok && res.status !== 404) throw new Error()
    } catch {
      setItems(before)
      setError('기록을 지우지 못했습니다. 다시 시도해 주세요.')
    }
  }

  async function removeAll() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/ask/history', { method: 'DELETE' })
      if (!res.ok) throw new Error()
      setItems([])
      setConfirmAll(false)
    } catch {
      setError('기록을 지우지 못했습니다. 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  if (loadFailed) {
    return (
      <Card padding="lg" className="text-center">
        <p className="font-semibold text-gray-900">기록을 불러오지 못했습니다.</p>
        <p className="text-sm text-gray-600 mt-1">잠시 후 새로고침해 주세요.</p>
      </Card>
    )
  }

  if (items.length === 0) {
    return (
      <Card padding="lg" className="text-center py-14">
        <MessageSquareText size={40} className="text-gray-300 mx-auto mb-4" aria-hidden="true" />
        <p className="font-semibold text-gray-900">아직 질문 기록이 없습니다</p>
        <p className="text-sm text-gray-600 mt-1">
          AI에게 질문하면 질문과 답변이 {retentionDays}일 동안 여기에 남습니다.
        </p>
        <Link href="/dashboard" className="inline-block mt-5">
          <Button>AI에게 질문하기</Button>
        </Link>
      </Card>
    )
  }

  return (
    <div>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <label htmlFor="history-q" className="sr-only">
            질문에서 찾기
          </label>
          <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <input
            id="history-q"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="질문에서 찾기"
            className="w-full h-11 pl-10 pr-3 rounded-btn border border-gray-300 bg-white text-[15px] text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary/25"
          />
        </div>
        <Button variant="secondary" onClick={() => setConfirmAll(true)} icon={<Trash2 size={15} />}>
          전체 삭제
        </Button>
      </div>

      <p className="mt-3 text-[13px] text-gray-600">
        {items.length}건 · 받은 지 {retentionDays}일이 지난 기록은 자동으로 지워집니다. 기록은 본인만 볼 수 있습니다.
      </p>

      {error && (
        <p role="alert" className="mt-3 text-sm text-status-error-ink">
          {error}
        </p>
      )}

      {filtered.length === 0 ? (
        <Card padding="lg" className="mt-4 text-center">
          <p className="font-semibold text-gray-900">찾는 질문이 없습니다.</p>
        </Card>
      ) : (
        <div className="mt-4 space-y-6">
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h2 className="px-1 mb-2 text-sm font-bold text-gray-700">{g.label}</h2>
              <ul className="rounded-card border border-gray-200 bg-white divide-y divide-gray-200">
                {g.items.map((it) => {
                  const left = Math.max(
                    0,
                    Math.ceil((new Date(it.created_at).getTime() + retentionDays * DAY_MS - Date.now()) / DAY_MS)
                  )
                  return (
                    <li key={it.id} className="flex items-stretch">
                      <Link
                        href={`/dashboard?h=${it.id}`}
                        className="flex-1 min-w-0 px-4 sm:px-5 py-3.5 hover:bg-gray-100 transition-colors"
                      >
                        <span className="block text-[15px] font-medium text-gray-900 line-clamp-2">{it.question}</span>
                        <span className="mt-1 flex items-center gap-2 text-xs text-gray-600">
                          {new Date(it.created_at).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}
                          {it.status === 'empty' && <Badge>근거 없음</Badge>}
                          {left <= 3 && <Badge variant="warning">{left <= 0 ? '오늘 삭제' : `${left}일 뒤 삭제`}</Badge>}
                        </span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => removeOne(it.id)}
                        aria-label={`기록 삭제: ${it.question.slice(0, 30)}`}
                        className="px-3.5 text-gray-500 hover:text-status-error-ink hover:bg-status-error-light transition-colors"
                      >
                        <Trash2 size={17} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <Modal open={confirmAll} onClose={() => setConfirmAll(false)} title="질문 기록 전체 삭제" size="sm">
        <p className="text-sm text-gray-700 mb-6">
          질문 기록 {items.length}건을 모두 지울까요? 지우면 되돌릴 수 없습니다.
        </p>
        <div className="flex gap-2 justify-end">
          <Button variant="secondary" onClick={() => setConfirmAll(false)}>
            취소
          </Button>
          <Button variant="danger" loading={busy} onClick={removeAll}>
            모두 삭제
          </Button>
        </div>
      </Modal>
    </div>
  )
}
