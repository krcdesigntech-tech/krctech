export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, BookOpen } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getFacility, getSectionsByIds, listFacilityTypes } from '@/lib/guidelines/queries'
import { FacilityDetail } from '@/components/guidelines/FacilityCard'
import { SetupNotice } from '@/components/guidelines/SetupNotice'

export default async function FacilityPage({ params }: { params: { code: string } }) {
  const code = decodeURIComponent(params.code)
  const db = await createClient()
  let facility, types
  try {
    ;[facility, types] = await Promise.all([getFacility(db, code), listFacilityTypes(db)])
  } catch (e) {
    return <SetupNotice message={(e as Error).message} />
  }
  if (!facility) notFound()
  const type = types.find((t) => t.key === facility.type_key) ?? null
  const guide = await getSectionsByIds(db, type?.guide_section_ids ?? [])
  const back = `/guidelines/facilities?${new URLSearchParams(
    Object.entries({ type: facility.type_key, sido: facility.sido ?? '', sgg: facility.sgg ?? '' }).filter(([, v]) => v)
  )}`

  return (
    <div className="max-w-[760px] mx-auto px-4 sm:px-6 py-6 space-y-4">
      <Link href={back} className="inline-flex items-center gap-1 text-sm text-gray-700 hover:text-primary-700">
        <ArrowLeft size={15} aria-hidden="true" /> {[facility.sido, facility.sgg].filter(Boolean).join(' ')} {type?.label ?? ''} 목록
      </Link>

      <FacilityDetail f={facility} type={type} />

      {guide.length > 0 && (
        <section aria-labelledby="fac-guide" className="rounded-card border border-gray-200 bg-white px-5 py-4">
          <h3 id="fac-guide" className="flex items-center gap-1.5 text-sm font-bold text-gray-900">
            <BookOpen size={16} aria-hidden="true" /> 설계 기준 보기
          </h3>
          <ul className="mt-2 space-y-1">
            {guide.map((s) => (
              <li key={s.id}>
                <Link href={`/guidelines/s/${encodeURIComponent(s.id)}`} className="text-[15px] text-primary-700 underline underline-offset-2">
                  조사설계실무요령 제{s.volume_id}편 {s.num} {s.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-xs text-gray-600">
        출처: 공공데이터포털 「한국농어촌공사_농업기반시설 시설제원 (공사관리 시설)」
        {type?.data_date ? `, ${type.data_date} 기준` : ''}
      </p>
    </div>
  )
}
