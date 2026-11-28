import Link from 'next/link'
import { BookOpen, Building2 } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSectionsByIds, listFacilityTypes } from '@/lib/guidelines/queries'
import { guideFor } from '@/lib/guidelines/project-map'
import type { Facility, FacilityType } from '@/lib/guidelines/types'

interface RegionSummary {
  type: FacilityType
  scope: string
  count: number
  ranges: Array<{ label: string; unit: string; min: number; max: number }>
  examples: Facility[]
  href: string
}

/** 숫자 제원 앞 3개 항목의 최소~최대 (0·의심 값 제외) */
function rangesOf(rows: Facility[], type: FacilityType) {
  const out: RegionSummary['ranges'] = []
  for (const [label, unit] of type.columns) {
    const vals = rows
      .map((r) => r.specs[label])
      .filter((s) => s && typeof s.v === 'number' && s.v > 0 && !s.suspect)
      .map((s) => s!.v as number)
    if (vals.length < 2) continue
    out.push({ label, unit, min: Math.min(...vals), max: Math.max(...vals) })
    if (out.length >= 3) break
  }
  return out
}

async function regionSummary(db: SupabaseClient, type: FacilityType, sido: string, sigungu: string): Promise<RegionSummary | null> {
  const select = 'code, type_key, name, addr, sido, sgg, completed_year, source_kind, sub_kind, branch, tel, specs'
  // 개수는 정확히 세고, 제원 범위는 앞 1000곳(PostgREST 한 번 응답 한도)으로 잡는다
  const base = () =>
    db
      .from('facilities')
      .select(select, { count: 'exact' })
      .eq('type_key', type.key)
      .eq('sido', sido)
      .is('retired_at', null)
      .order('code')
  // 시군구가 맞는 시설이 있으면 시군구, 없으면 시도 범위
  let { data, count } = await base().eq('sgg', sigungu).limit(1000)
  let scope = `${sido} ${sigungu}`
  let params: Record<string, string> = { type: type.key, sido, sgg: sigungu }
  if (!data?.length) {
    ;({ data, count } = await base().limit(1000))
    scope = sido
    params = { type: type.key, sido }
  }
  const rows = (data ?? []) as Facility[]
  if (!rows.length) return null
  return {
    type,
    scope,
    count: count ?? rows.length,
    ranges: rangesOf(rows, type),
    examples: rows.slice(0, 4),
    href: `/guidelines/facilities?${new URLSearchParams(params)}`,
  }
}

const fmt = (n: number) => n.toLocaleString('ko-KR', { maximumFractionDigits: 2 })

/** 사업 상세: 이 사업에 필요한 실무요령 + 사업 지역의 기존 시설 */
export async function ProjectGuidelines({
  db,
  projectType,
  sido,
  sigungu,
}: {
  db: SupabaseClient
  projectType: string | null
  sido?: string | null
  sigungu?: string | null
}) {
  const guide = guideFor(projectType)
  if (!guide) return null
  let sections, types
  try {
    ;[sections, types] = await Promise.all([
      getSectionsByIds(db, Array.from(new Set(guide.steps.flatMap((s) => s.sectionIds)))),
      listFacilityTypes(db),
    ])
  } catch {
    return null // 실무요령 테이블이 아직 없으면 조용히 뺀다
  }
  if (!sections.length) return null
  const byId = new Map(sections.map((s) => [s.id, s]))
  const regions =
    sido && guide.facilityTypes.length
      ? (
          await Promise.all(
            guide.facilityTypes
              .map((k) => types.find((t) => t.key === k))
              .filter((t): t is FacilityType => !!t)
              .map((t) => regionSummary(db, t, sido, sigungu ?? '').catch(() => null))
          )
        ).filter((r): r is RegionSummary => !!r)
      : []

  return (
    <section aria-labelledby="project-guide" className="space-y-4">
      <h2 id="project-guide" className="flex items-center gap-2 text-base font-bold text-gray-900">
        <BookOpen size={17} className="text-gray-500" aria-hidden="true" />
        이 사업에 필요한 실무요령
      </h2>
      <ol className="rounded-card border border-gray-200 bg-white divide-y divide-gray-200">
        {guide.steps.map((step) => {
          const items = step.sectionIds.map((id) => byId.get(id)).filter(Boolean)
          if (!items.length) return null
          return (
            <li key={step.stage} className="flex flex-col sm:flex-row gap-1 sm:gap-4 px-4 py-3">
              <span className="sm:w-24 shrink-0 text-xs font-semibold text-primary-700 pt-0.5">{step.stage}</span>
              <ul className="flex flex-wrap gap-x-4 gap-y-1">
                {items.map((s) => (
                  <li key={s!.id}>
                    <Link href={`/guidelines/s/${encodeURIComponent(s!.id)}`} className="text-sm text-gray-900 hover:text-primary-700 hover:underline underline-offset-2">
                      <span className="text-gray-600">{s!.volume_id}편</span> {s!.num} {s!.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
      </ol>

      {regions.map((r) => (
        <div key={r.type.key} className="rounded-card border border-gray-200 bg-white px-4 py-3">
          <p className="flex flex-wrap items-center gap-x-2 text-sm">
            <Building2 size={16} className="text-gray-500" aria-hidden="true" />
            <span className="font-semibold text-gray-900">
              {r.scope}의 기존 {r.type.label} {r.count.toLocaleString('ko-KR')}곳
            </span>
            <Link href={r.href} className="text-primary-700 underline underline-offset-2">
              목록 보기
            </Link>
          </p>
          {r.ranges.length > 0 && (
            <dl className="mt-2 grid gap-2 sm:grid-cols-3 text-sm">
              {r.ranges.map((g) => (
                <div key={g.label} className="rounded-lg bg-gray-100/70 px-3 py-2">
                  <dt className="text-xs text-gray-600">{g.label}</dt>
                  <dd className="tabular-nums text-gray-900">
                    {fmt(g.min)} ~ {fmt(g.max)} {g.unit}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-2 flex flex-wrap gap-2 text-sm">
            {r.examples.map((f) => (
              <Link
                key={f.code}
                href={`/guidelines/facilities/${encodeURIComponent(f.code)}`}
                className="px-2.5 py-1 rounded-full border border-gray-300 hover:border-primary-600 hover:text-primary-700"
              >
                {f.name}
              </Link>
            ))}
          </p>
          <p className="mt-2 text-xs text-gray-600">유사 사례 비교용 · 공공데이터포털 시설제원{r.type.data_date ? ` (${r.type.data_date} 기준)` : ''}</p>
        </div>
      ))}
    </section>
  )
}
