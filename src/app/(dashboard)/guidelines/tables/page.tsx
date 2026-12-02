export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { Search, Table2 } from 'lucide-react'
import { getCachedTables, getCachedVolumes } from '@/lib/guidelines/cached'
import { VolumeTabs } from '@/components/guidelines/VolumeTabs'
import { SetupNotice } from '@/components/guidelines/SetupNotice'

export default async function TablesPage({ searchParams }: { searchParams?: { vol?: string; q?: string } }) {
  const vol = Number(searchParams?.vol) || null
  const q = (searchParams?.q ?? '').trim()
  let volumes, allTables
  try {
    ;[volumes, allTables] = await Promise.all([getCachedVolumes(), getCachedTables(vol)])
  } catch (e) {
    return <SetupNotice message={(e as Error).message} />
  }
  const needle = q.toLowerCase()
  const tables = needle
    ? allTables.filter((t) => `${t.table.caption} ${t.title} ${t.num}`.toLowerCase().includes(needle))
    : allTables
  const qs = (v: number | null) => `/guidelines/tables?${new URLSearchParams({ ...(v ? { vol: String(v) } : {}), ...(q ? { q } : {}) })}`

  return (
    <div className="max-w-[920px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900">표 모음</h2>
          <p className="text-sm text-gray-600">제목이 있는 표 {tables.length}개 — 누르면 그 표가 있는 절로 갑니다.</p>
        </div>
        <form method="get" role="search" className="sm:w-[300px]">
          {vol ? <input type="hidden" name="vol" value={vol} /> : null}
          <label htmlFor="table-q" className="sr-only">표 제목 찾기</label>
          <div className="flex items-center gap-2 h-10 px-3 rounded-btn border border-gray-300 bg-white focus-within:border-primary-600">
            <Search size={16} className="text-gray-500" aria-hidden="true" />
            <input id="table-q" name="q" type="search" defaultValue={q} placeholder="표 제목 찾기" className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none" />
          </div>
        </form>
      </div>
      <VolumeTabs volumes={volumes} current={vol} withAll hrefOf={qs} />

      {tables.length === 0 ? (
        <p className="text-gray-600">맞는 표가 없습니다.</p>
      ) : (
        <ul className="rounded-card border border-gray-200 bg-white divide-y divide-gray-200">
          {tables.map((t) => (
            <li key={`${t.id}-${t.table.bi}`}>
              <Link
                href={`/guidelines/s/${encodeURIComponent(t.id)}#t${t.table.bi}`}
                className="flex items-start gap-3 px-4 py-3 hover:bg-gray-100/60"
              >
                <Table2 size={16} className="mt-1 text-gray-500 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block font-medium text-gray-900">{t.table.caption}</span>
                  <span className="block text-xs text-gray-600">
                    {t.volume_id}편 {t.num} {t.title} · {t.table.rows}행 {t.table.cols}열
                    {t.print_page ? ` · p.${t.print_page}` : ''}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
