export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { unstable_cache } from 'next/cache'
import { BookOpen, Building2, ListTree, Table2, Type } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { listFacilityStats, listFacilityTypes, listVolumes, getSyncState, VOLUME_BLURB } from '@/lib/guidelines/queries'
import { GuidelineSearchForm } from '@/components/guidelines/GuidelineSearchForm'
import { RecentSections } from '@/components/guidelines/RecentSections'
import { SetupNotice } from '@/components/guidelines/SetupNotice'

/** 실무요령 첫 화면 자료는 동기화 때만 바뀌므로 서버 캐시에 둔다(1시간, 동기화 시 무효화). */
const getGuidelinesHomeData = unstable_cache(
  async () => {
    const db = createAdminClient()
    const [volumes, types, stats, syncMap] = await Promise.all([
      listVolumes(db),
      listFacilityTypes(db),
      listFacilityStats(db),
      getSyncState(db),
    ])
    return { volumes, types, stats, syncEntries: Array.from(syncMap.entries()) }
  },
  ['guidelines-home'],
  { revalidate: 3600, tags: ['guidelines'] }
)

const EXAMPLES: Array<[string, string]> = [
  ['여유고', '/guidelines/search?q=여유고'],
  ['물넘이', '/guidelines/search?q=물넘이'],
  ['설계홍수량', '/guidelines/search?q=설계홍수량'],
  ['4.2.1', '/guidelines/search?q=4.2.1'],
  ['용천 저수지', '/guidelines/search?q=용천 저수지'],
]

export default async function GuidelinesHome() {
  let volumes, types, stats, sync
  try {
    const data = await getGuidelinesHomeData()
    volumes = data.volumes
    types = data.types
    stats = data.stats
    sync = new Map(data.syncEntries)
  } catch (e) {
    return <SetupNotice message={(e as Error).message} />
  }
  if (!volumes.length) return <SetupNotice message="실무요령 자료가 아직 들어오지 않았습니다." />

  const facilityTotal = types.reduce((n, t) => n + t.facility_count, 0)
  const g = sync.get('guidelines')
  const f = sync.get('facilities')

  return (
    <div className="max-w-container mx-auto px-4 sm:px-6 py-8 space-y-10">
      <section aria-labelledby="guide-search" className="max-w-[720px]">
        <h2 id="guide-search" className="text-2xl font-bold text-gray-900">
          설계 기준을 찾아보세요
        </h2>
        <p className="mt-1 text-sm text-gray-600">본문·표·그림 제목과 용어, 시설 이름을 한 번에 찾습니다.</p>
        <div className="mt-4">
          <GuidelineSearchForm size="lg" />
        </div>
        <p className="mt-3 flex flex-wrap gap-2 text-sm">
          <span className="sr-only">예: </span>
          {EXAMPLES.map(([label, href]) => (
            <Link
              key={label}
              href={href}
              className="px-3 py-1.5 rounded-full border border-gray-300 bg-white text-gray-800 hover:border-primary-600 hover:text-primary-700"
            >
              {label}
            </Link>
          ))}
        </p>
      </section>

      <RecentSections />

      <section aria-labelledby="guide-vols">
        <h2 id="guide-vols" className="flex items-center gap-2 text-base font-bold text-gray-900">
          <BookOpen size={17} className="text-gray-500" aria-hidden="true" />
          7개 편
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {volumes.map((v) => (
            <li key={v.id}>
              <Link
                href={`/guidelines/${v.id}`}
                className="block h-full rounded-card border border-gray-200 bg-white p-4 hover:border-primary-600 hover:shadow-card-hover transition"
              >
                <p className="text-xs font-semibold text-primary-700">제{v.id}편 · {v.edition_year}년판</p>
                <p className="mt-1 text-lg font-bold text-gray-900">{v.name}</p>
                <p className="mt-1 text-sm text-gray-600 leading-snug">{VOLUME_BLURB[v.id]}</p>
                <p className="mt-2 text-xs text-gray-500">
                  절 {v.section_count} · 원문 {v.pdf_pages}쪽
                </p>
              </Link>
            </li>
          ))}
          <li>
            <Link
              href="/guidelines/facilities"
              className="block h-full rounded-card border border-gray-200 bg-surface-card/50 p-4 hover:border-primary-600 hover:shadow-card-hover transition"
            >
              <p className="text-xs font-semibold text-accent-teal-ink">시설정보</p>
              <p className="mt-1 text-lg font-bold text-gray-900 flex items-center gap-1.5">
                <Building2 size={18} aria-hidden="true" /> 농업기반시설
              </p>
              <p className="mt-1 text-sm text-gray-600 leading-snug">
                저수지·양배수장·취입보·방조제 등 {facilityTotal.toLocaleString('ko-KR')}곳의 제원
              </p>
            </Link>
          </li>
        </ul>
      </section>

      <section aria-label="바로 가기" className="grid gap-3 sm:grid-cols-3">
        {[
          { href: '/guidelines/terms', icon: Type, title: '용어 사전', desc: '실무요령에 정의된 용어와 그 절' },
          { href: '/guidelines/tables', icon: Table2, title: '표 모음', desc: '제목이 있는 표를 편·장별로' },
          { href: '/guidelines/1', icon: ListTree, title: '전체 목차', desc: '편 → 장 → 절 차례' },
        ].map(({ href, icon: Icon, title, desc }) => (
          <Link
            key={href}
            href={href}
            className="flex items-start gap-3 rounded-card border border-gray-200 bg-white p-4 hover:border-primary-600"
          >
            <Icon size={20} className="mt-0.5 text-gray-500 shrink-0" aria-hidden="true" />
            <span>
              <span className="block font-semibold text-gray-900">{title}</span>
              <span className="block text-sm text-gray-600">{desc}</span>
            </span>
          </Link>
        ))}
      </section>

      {stats.length > 0 && (
        <section aria-labelledby="fac-stats">
          <h2 id="fac-stats" className="text-base font-bold text-gray-900">
            전국 농업생산기반시설 현황
          </h2>
          <div className="mt-3 overflow-x-auto rounded-card border border-gray-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-gray-100 text-gray-700">
                <tr>
                  <th scope="col" className="px-4 py-2 text-left font-semibold">시설</th>
                  <th scope="col" className="px-4 py-2 text-right font-semibold">전체</th>
                  <th scope="col" className="px-4 py-2 text-right font-semibold">공사 관리</th>
                  <th scope="col" className="px-4 py-2 text-right font-semibold">지자체 관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {stats.map((s) => (
                  <tr key={s.type_label}>
                    <th scope="row" className="px-4 py-2 text-left font-medium text-gray-900">{s.type_label}</th>
                    <td className="px-4 py-2 text-right tabular-nums">{s.total.toLocaleString('ko-KR')}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{s.krc_managed.toLocaleString('ko-KR')}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{s.local_managed.toLocaleString('ko-KR')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-gray-600">출처: {stats[0].source}</p>
        </section>
      )}

      <footer className="border-t border-gray-200 pt-4 text-xs text-gray-600 space-y-1">
        <p>
          본문: 한국농어촌공사 조사설계실무요령 (조사설계실무요령 대시보드에서 가져옴
          {g ? `, ${new Date(g.synced_at).toLocaleDateString('ko-KR')} 동기화` : ''})
        </p>
        <p>
          시설정보: 공공데이터포털 「한국농어촌공사_농업기반시설 시설제원 (공사관리 시설)」
          {f ? `, ${new Date(f.synced_at).toLocaleDateString('ko-KR')} 동기화` : ''}
        </p>
      </footer>
    </div>
  )
}
