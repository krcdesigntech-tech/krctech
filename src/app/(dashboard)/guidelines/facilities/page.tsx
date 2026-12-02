export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { BookOpen, Download, Search } from 'lucide-react'
import { clsx } from 'clsx'
import { createClient } from '@/lib/supabase/server'
import { facilityKindLabel, listFacilities } from '@/lib/guidelines/queries'
import {
  getCachedFacilityRegionEntries,
  getCachedFacilityTypes,
  getCachedSectionsByIds,
} from '@/lib/guidelines/cached'
import { formatSpec } from '@/components/guidelines/FacilityCard'
import { RegionSelect } from '@/components/guidelines/RegionSelect'
import { SetupNotice } from '@/components/guidelines/SetupNotice'

const PAGE_SIZE = 50

export default async function FacilitiesPage({
  searchParams,
}: {
  searchParams?: { type?: string; sido?: string; sgg?: string; q?: string; page?: string }
}) {
  const db = await createClient()
  let types
  try {
    types = await getCachedFacilityTypes()
  } catch (e) {
    return <SetupNotice message={(e as Error).message} />
  }
  if (!types.length) return <SetupNotice message="시설정보가 아직 들어오지 않았습니다." />

  const type = types.find((t) => t.key === searchParams?.type) ?? types[0]
  const regionEntries = await getCachedFacilityRegionEntries(type.key)
  const regions = new Map(regionEntries)
  const sido = searchParams?.sido && regions.has(searchParams.sido) ? searchParams.sido : ''
  const sgg = sido && searchParams?.sgg && regions.get(sido)!.includes(searchParams.sgg) ? searchParams.sgg : ''
  const q = (searchParams?.q ?? '').trim().slice(0, 50)
  const page = Math.max(1, Number(searchParams?.page) || 1)

  const [{ rows, total }, guide] = await Promise.all([
    listFacilities(db, { type: type.key, sido, sgg, q, page, pageSize: PAGE_SIZE }),
    getCachedSectionsByIds(type.guide_section_ids.join(',')),
  ])
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const params: Record<string, string> = { type: type.key, sido, sgg, q }
  const link = (over: Record<string, string | number>) =>
    `/guidelines/facilities?${new URLSearchParams(
      Object.entries({ ...params, ...over }).filter(([, v]) => v !== '' && v !== 1).map(([k, v]) => [k, String(v)])
    )}`
  const cols = type.columns.slice(0, 5)

  return (
    <div className="max-w-container mx-auto px-4 sm:px-6 py-6 space-y-4">
      <div>
        <h2 className="text-xl font-bold text-gray-900">시설정보</h2>
        <p className="text-sm text-gray-600">
          한국농어촌공사 관리 농업기반시설의 제원 · 공공데이터포털 시설제원
          {type.data_date ? ` (${type.label} ${type.data_date} 기준)` : ''}
        </p>
      </div>

      <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="시설 종류">
        {types.map((t) => (
          <li key={t.key} className="shrink-0">
            <Link
              href={`/guidelines/facilities?type=${encodeURIComponent(t.key)}`}
              aria-current={t.key === type.key ? 'page' : undefined}
              className={clsx(
                'inline-block text-sm px-3 py-1.5 rounded-full border',
                t.key === type.key
                  ? 'border-primary-600 bg-primary-light text-primary-700 font-semibold'
                  : 'border-gray-300 bg-white text-gray-700 hover:border-primary-600'
              )}
            >
              {t.label} <span className="tabular-nums">{t.facility_count.toLocaleString('ko-KR')}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="flex flex-col lg:flex-row lg:items-center gap-2">
        <RegionSelect basePath="/guidelines/facilities" params={params} regions={Array.from(regions.entries())} />
        <form method="get" role="search" className="flex-1 flex gap-2">
          <input type="hidden" name="type" value={type.key} />
          {sido && <input type="hidden" name="sido" value={sido} />}
          {sgg && <input type="hidden" name="sgg" value={sgg} />}
          <label htmlFor="fac-q" className="sr-only">시설 이름·주소</label>
          <div className="flex-1 flex items-center gap-2 h-10 px-3 rounded-btn border border-gray-300 bg-white focus-within:border-primary-600">
            <Search size={16} className="text-gray-500" aria-hidden="true" />
            <input id="fac-q" name="q" type="search" defaultValue={q} placeholder="시설 이름·주소" className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none" />
          </div>
          <button type="submit" className="h-10 px-3 rounded-btn bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700">
            찾기
          </button>
        </form>
        <a
          href={`/api/guidelines/facilities/export?${new URLSearchParams(Object.entries(params).filter(([, v]) => v))}`}
          className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-btn border border-gray-300 bg-white text-sm font-medium text-gray-800 hover:border-primary-600"
        >
          <Download size={15} aria-hidden="true" /> CSV
        </a>
      </div>

      {guide.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
          <BookOpen size={15} className="text-gray-500" aria-hidden="true" />
          설계 기준:
          {guide.map((s) => (
            <Link
              key={s.id}
              href={`/guidelines/s/${encodeURIComponent(s.id)}`}
              className="text-primary-700 underline underline-offset-2"
            >
              제{s.volume_id}편 {s.num} {s.title}
            </Link>
          ))}
        </p>
      )}

      <p className="text-sm text-gray-700">
        <strong className="tabular-nums">{total.toLocaleString('ko-KR')}</strong>곳
        {pages > 1 ? ` · ${page}/${pages}쪽` : ''}
      </p>

      {rows.length === 0 ? (
        <p className="rounded-card border border-gray-200 bg-white px-4 py-6 text-center text-gray-600">조건에 맞는 시설이 없습니다.</p>
      ) : (
        <div className="overflow-x-auto rounded-card border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-gray-100 text-gray-700">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-semibold whitespace-nowrap">시설</th>
                <th scope="col" className="px-3 py-2 text-left font-semibold whitespace-nowrap">지역</th>
                <th scope="col" className="px-3 py-2 text-left font-semibold whitespace-nowrap">준공</th>
                {cols.map(([label, unit]) => (
                  <th key={label} scope="col" className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                    {label}
                    {unit ? <span className="font-normal text-gray-600"> ({unit})</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {rows.map((f) => (
                <tr key={f.code} className="hover:bg-gray-100/60">
                  <th scope="row" className="px-3 py-2 text-left font-medium whitespace-nowrap">
                    <Link href={`/guidelines/facilities/${encodeURIComponent(f.code)}`} className="text-gray-900 hover:text-primary-700 hover:underline underline-offset-2">
                      {f.name}
                    </Link>
                    {type.key === '양배수장' && <span className="ml-1.5 text-xs text-gray-600">{facilityKindLabel(f)}</span>}
                  </th>
                  <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{[f.sido, f.sgg].filter(Boolean).join(' ')}</td>
                  <td className="px-3 py-2 text-gray-700 tabular-nums">{f.completed_year ?? '-'}</td>
                  {cols.map(([label]) => {
                    const s = f.specs[label]
                    return (
                      <td key={label} className={clsx('px-3 py-2 text-right tabular-nums whitespace-nowrap', s?.suspect ? 'text-status-warning-ink' : 'text-gray-900')}>
                        {formatSpec(s ? { ...s, u: '' } : undefined)}
                        {s?.suspect ? (
                          <span title="확인 필요">
                            {' '}※<span className="sr-only">확인 필요</span>
                          </span>
                        ) : null}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="쪽 이동" className="flex items-center justify-center gap-2">
          {page > 1 && (
            <Link href={link({ page: page - 1 })} className="h-9 px-3 inline-flex items-center rounded-btn border border-gray-300 bg-white text-sm hover:border-primary-600">
              이전
            </Link>
          )}
          <span className="text-sm text-gray-700 tabular-nums">
            {page} / {pages}
          </span>
          {page < pages && (
            <Link href={link({ page: page + 1 })} className="h-9 px-3 inline-flex items-center rounded-btn border border-gray-300 bg-white text-sm hover:border-primary-600">
              다음
            </Link>
          )}
        </nav>
      )}
      <p className="text-xs text-gray-600">
        ※ 표시는 원자료 값을 그대로 옮겼지만 확인이 필요한 항목입니다. 빈칸(-)은 원자료에 값이 없거나 0 인 항목입니다.
      </p>
    </div>
  )
}
