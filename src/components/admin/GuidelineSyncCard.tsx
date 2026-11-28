'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'

interface State {
  source: string
  version: string | null
  synced_at: string
  stats: Record<string, unknown>
}

const LABEL: Record<string, string> = { guidelines: '실무요령', facilities: '시설정보' }

/** 관리자 화면: 실무요령·시설정보 동기화 상태와 '지금 동기화' */
export function GuidelineSyncCard({ states }: { states: State[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function run(force: boolean) {
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch(`/api/guidelines/sync${force ? '?force=1' : ''}`, { method: 'POST' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok || !j.ok) throw new Error(j.error || `HTTP ${res.status}`)
      const parts = (j.results as Array<{ source: string; skipped: boolean; stats: Record<string, unknown> }>).map((r) =>
        r.skipped
          ? `${LABEL[r.source]}: 원본이 그대로라 건너뜀`
          : `${LABEL[r.source]}: ${r.source === 'guidelines' ? `바뀐 절 ${r.stats.changed ?? 0}` : `시설 ${r.stats.facilities ?? 0}곳, 사라진 시설 ${r.stats.retired ?? 0}`}`
      )
      setMessage(parts.join(' · '))
      router.refresh()
    } catch (e) {
      setMessage(`동기화 실패: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bg-white rounded-card border border-gray-200 p-6 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="text-base font-semibold text-gray-900">실무요령·시설정보 동기화</h2>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => run(false)}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-btn bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-60"
          >
            {busy ? <Spinner size="sm" /> : <RefreshCw size={15} aria-hidden="true" />}
            지금 동기화
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(true)}
            className="h-9 px-3 rounded-btn border border-gray-300 bg-white text-sm font-medium text-gray-800 hover:border-primary-600 disabled:opacity-60"
          >
            강제로 다시
          </button>
        </div>
      </div>
      <table className="w-full text-sm">
        <thead className="text-gray-600">
          <tr>
            <th scope="col" className="py-1.5 text-left font-medium">자료</th>
            <th scope="col" className="py-1.5 text-left font-medium">원본 버전</th>
            <th scope="col" className="py-1.5 text-left font-medium">마지막 동기화</th>
            <th scope="col" className="py-1.5 text-left font-medium">내용</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {['guidelines', 'facilities'].map((src) => {
            const s = states.find((x) => x.source === src)
            return (
              <tr key={src}>
                <th scope="row" className="py-2 text-left font-medium text-gray-900">{LABEL[src]}</th>
                <td className="py-2 text-gray-700 tabular-nums">{s?.version ?? '-'}</td>
                <td className="py-2 text-gray-700">{s ? new Date(s.synced_at).toLocaleString('ko-KR') : '아직 없음'}</td>
                <td className="py-2 text-gray-700">
                  {s
                    ? src === 'guidelines'
                      ? `절 ${s.stats.sections ?? '-'} · 표 ${s.stats.tables ?? '-'} · 용어 ${s.stats.terms ?? '-'}`
                      : `시설 ${s.stats.facilities ?? '-'}곳`
                    : '-'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {message && (
        <p role="status" className="mt-3 text-sm text-gray-800">
          {message}
        </p>
      )}
      <p className="mt-2 text-xs text-gray-600">
        원본: 조사설계실무요령 대시보드(GitHub Pages). 매주 월요일 새벽 자동으로 확인합니다. 원본 버전이 같으면 건너뜁니다.
      </p>
    </div>
  )
}
