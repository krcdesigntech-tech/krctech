'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { History } from 'lucide-react'

/** 최근 본 절 (이 브라우저에만 저장) */
const KEY = 'guidelines.recent'
const MAX = 8

interface Recent {
  id: string
  label: string
}

function read(): Recent[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v.filter((x) => x && typeof x.id === 'string' && typeof x.label === 'string') : []
  } catch {
    return []
  }
}

/** 절 화면에 넣어 두면 열 때마다 기록한다 */
export function RecordRecent({ id, label }: Recent) {
  useEffect(() => {
    try {
      const list = [{ id, label }, ...read().filter((r) => r.id !== id)].slice(0, MAX)
      localStorage.setItem(KEY, JSON.stringify(list))
    } catch {
      /* 저장 못 하면 기록만 빠진다 */
    }
  }, [id, label])
  return null
}

export function RecentSections() {
  const [items, setItems] = useState<Recent[]>([])
  useEffect(() => setItems(read()), [])
  if (!items.length) return null
  return (
    <section aria-labelledby="recent-guide">
      <h2 id="recent-guide" className="flex items-center gap-2 text-base font-bold text-gray-900">
        <History size={17} className="text-gray-500" aria-hidden="true" />
        최근 본 절
      </h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {items.map((r) => (
          <li key={r.id}>
            <Link
              href={`/guidelines/s/${encodeURIComponent(r.id)}`}
              className="inline-block text-sm px-3 py-1.5 rounded-full border border-gray-300 bg-white text-gray-800 hover:border-primary-600 hover:text-primary-700"
            >
              {r.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
