'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Badge } from '@/components/ui/Badge'
import { TRIGGER_LABEL } from '@/lib/permit-engine/evaluate'
import type { PermitItem } from '@/lib/projects/permits'

export type { PermitItem }

const STATUS_LABEL = {
  pending: '대기',
  in_progress: '진행',
  completed: '완료',
  not_applicable: '해당 없음',
} as const

const TRIGGER_VARIANT = {
  mandatory: 'error',
  recommended: 'primary',
  review_needed: 'amber',
} as const

export function PermitList({ projectId, items }: { projectId: string; items: PermitItem[] }) {
  const [rows, setRows] = useState(items)
  const [error, setError] = useState<string | null>(null)
  const applicable = rows.filter((row) => row.status !== 'not_applicable')
  const skipped = rows.filter((row) => row.status === 'not_applicable')

  async function setStatus(id: string, status: PermitItem['status']) {
    setError(null)
    const prev = rows
    setRows(rows.map((row) => (row.id === id ? { ...row, status } : row)))
    const res = await fetch(`/api/projects/${projectId}/permits/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    if (!res.ok) {
      setRows(prev)
      const body = await res.json().catch(() => ({}))
      setError(body.error ?? '상태를 바꾸지 못했습니다.')
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="text-sm text-status-error">
          {error}
        </p>
      )}
      {applicable.length === 0 && (
        <p className="text-sm text-gray-600">
          이번 조건에 해당하는 확인된 규칙이 없습니다. 관리자가 규칙을 확인하기 전에는 체크리스트가 비어 있습니다.
        </p>
      )}
      <ul className="space-y-3">
        {applicable.map((item) => (
          <li key={item.id} className="rounded-lg border border-gray-200 bg-white px-4 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-semibold text-gray-900">{item.title}</h3>
              <Badge variant={TRIGGER_VARIANT[item.triggers]}>{TRIGGER_LABEL[item.triggers]}</Badge>
              <Badge>{item.category}</Badge>
            </div>
            {item.rationale && <p className="mt-2 text-sm leading-6 text-gray-700">{item.rationale}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="text-sm text-gray-600">
                진행
                <select
                  className="ml-2 h-9 rounded-btn border border-gray-200 bg-white px-2 text-sm text-gray-900"
                  value={item.status}
                  onChange={(e) => setStatus(item.id, e.target.value as PermitItem['status'])}
                >
                  {Object.entries(STATUS_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <Link href={item.askHref} className="text-sm font-medium text-primary-700 hover:underline">
                이 항목을 AI에게 묻기
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {skipped.length > 0 && (
        <details className="text-sm text-gray-600">
          <summary className="cursor-pointer font-medium text-gray-800">해당 없음 {skipped.length}건</summary>
          <ul className="mt-2 space-y-1">
            {skipped.map((item) => (
              <li key={item.id}>{item.title}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
