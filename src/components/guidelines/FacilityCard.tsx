import Link from 'next/link'
import { AlertTriangle, Building2, Phone } from 'lucide-react'
import { facilityKindLabel } from '@/lib/guidelines/queries'
import type { Facility, FacilitySpec, FacilityType } from '@/lib/guidelines/types'

export function formatSpec(s: FacilitySpec | undefined): string {
  // 원본 대시보드처럼 0 은 값 없음으로 본다
  if (!s || s.v === null || s.v === '' || s.v === undefined || s.v === 0) return '-'
  const v = typeof s.v === 'number' ? s.v.toLocaleString('ko-KR', { maximumFractionDigits: 3 }) : s.v
  return s.u ? `${v} ${s.u}` : String(v)
}

/** 시설 한 곳의 요약 (검색 결과·목록용) */
export function FacilitySummary({ f, type }: { f: Facility; type?: FacilityType }) {
  const cols = type?.columns.slice(0, 4) ?? Object.keys(f.specs).slice(0, 4).map((k) => [k, ''] as [string, string])
  return (
    <Link
      href={`/guidelines/facilities/${encodeURIComponent(f.code)}`}
      className="block rounded-card border border-gray-200 bg-white px-4 py-3 hover:border-primary-600"
    >
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-bold text-gray-900">{f.name}</span>
        <span className="text-xs font-semibold text-accent-teal-ink">{facilityKindLabel(f)}</span>
        <span className="text-xs text-gray-600">{[f.sido, f.sgg].filter(Boolean).join(' ')}</span>
      </p>
      <dl className="mt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-0.5 text-[13px]">
        {cols.map(([label]) => (
          <div key={label} className="min-w-0">
            <dt className="text-gray-600 truncate">{label}</dt>
            <dd className="text-gray-900 tabular-nums truncate">{formatSpec(f.specs[label])}</dd>
          </div>
        ))}
      </dl>
    </Link>
  )
}

/** 시설 상세: 제원 표 전부 + 관리 정보 */
export function FacilityDetail({ f, type }: { f: Facility; type: FacilityType | null }) {
  const cols = type?.columns ?? Object.entries(f.specs).map(([k, s]) => [k, s.u] as [string, string])
  const suspect = cols.some(([label]) => f.specs[label]?.suspect)
  return (
    <div className="space-y-4">
      <div className="rounded-card border border-gray-200 bg-white px-5 py-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-accent-teal-ink">
          <Building2 size={16} aria-hidden="true" /> {facilityKindLabel(f)}
          {f.source_kind ? <span className="text-gray-600 font-normal">· {f.source_kind}</span> : null}
        </p>
        <h2 className="mt-1 text-2xl font-bold text-gray-900">{f.name}</h2>
        <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          <div className="flex gap-2">
            <dt className="w-16 shrink-0 text-gray-600">주소</dt>
            <dd className="text-gray-900">{f.addr ?? '-'}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-16 shrink-0 text-gray-600">준공</dt>
            <dd className="text-gray-900">{f.completed_year ? `${f.completed_year}${/^\d+$/.test(f.completed_year) ? '년' : ''}` : '-'}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-16 shrink-0 text-gray-600">관리 지사</dt>
            <dd className="text-gray-900">{f.branch ? `${f.branch}지사` : '-'}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-16 shrink-0 text-gray-600">연락처</dt>
            <dd className="text-gray-900">
              {f.tel ? (
                <a href={`tel:${f.tel.replace(/[^\d]/g, '')}`} className="inline-flex items-center gap-1 text-primary-700 underline underline-offset-2">
                  <Phone size={13} aria-hidden="true" /> {f.tel}
                </a>
              ) : (
                '-'
              )}
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-16 shrink-0 text-gray-600">시설코드</dt>
            <dd className="text-gray-900 tabular-nums">{f.code}</dd>
          </div>
        </dl>
      </div>

      <div className="rounded-card border border-gray-200 bg-white overflow-hidden">
        <h3 className="px-5 py-3 border-b border-gray-200 text-sm font-bold text-gray-900">제원</h3>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-gray-200">
            {cols.map(([label]) => {
              const s = f.specs[label]
              return (
                <tr key={label}>
                  <th scope="row" className="w-2/5 px-5 py-2 text-left font-medium text-gray-700 bg-gray-50">
                    {label}
                  </th>
                  <td className="px-5 py-2 text-gray-900 tabular-nums">
                    {formatSpec(s)}
                    {s?.suspect && (
                      <span className="ml-2 inline-flex items-center gap-0.5 text-xs font-medium text-status-warning-ink">
                        <AlertTriangle size={12} aria-hidden="true" /> 확인 필요
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {suspect && (
          <p className="px-5 py-2 border-t border-gray-200 text-xs text-gray-600">
            ‘확인 필요’는 원자료 값을 그대로 옮겼지만 확인이 필요한 항목입니다. 설계에 쓰기 전 관리 지사에 확인하세요.
          </p>
        )}
      </div>
    </div>
  )
}
