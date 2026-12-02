export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { BookMarked, Hash } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import {
  findByNumber,
  findFacilitiesByName,
  findTerm,
  searchSections,
} from '@/lib/guidelines/queries'
import { getCachedFacilityTypes, getCachedVolumes } from '@/lib/guidelines/cached'
import { escapeHtml } from '@/lib/guidelines/eq'
import { GuidelineSearchForm } from '@/components/guidelines/GuidelineSearchForm'
import { VolumeTabs } from '@/components/guidelines/VolumeTabs'
import { FacilitySummary } from '@/components/guidelines/FacilityCard'
import { SetupNotice } from '@/components/guidelines/SetupNotice'

function mark(text: string, terms: string[]): string {
  const safe = escapeHtml(text)
  const pattern = terms.map((t) => escapeHtml(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  return pattern ? safe.replace(new RegExp(`(${pattern})`, 'gi'), '<mark>$1</mark>') : safe
}

export default async function GuidelineSearchPage({ searchParams }: { searchParams?: { q?: string; vol?: string } }) {
  const q = (searchParams?.q ?? '').trim().slice(0, 100)
  const vol = Number(searchParams?.vol) || null
  const db = await createClient()

  let volumes
  try {
    volumes = await getCachedVolumes()
  } catch (e) {
    return <SetupNotice message={(e as Error).message} />
  }

  const [result, numbered, term, facilities, types] = q
    ? await Promise.all([
        searchSections(db, q, { volumeId: vol ?? undefined }),
        findByNumber(db, q),
        findTerm(db, q),
        findFacilitiesByName(db, q),
        getCachedFacilityTypes(),
      ])
    : [{ hits: [], terms: [] }, [], null, [], []]
  const typeByKey = new Map(types.map((t) => [t.key, t]))
  const qs = (v: number | null) => `/guidelines/search?${new URLSearchParams({ q, ...(v ? { vol: String(v) } : {}) })}`
  const sectionHref = (id: string) => `/guidelines/s/${encodeURIComponent(id)}${q ? `?q=${encodeURIComponent(q)}` : ''}`
  const volName = new Map(volumes.map((v) => [v.id, v.name]))

  return (
    <div className="max-w-[920px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <GuidelineSearchForm q={q} volumeId={vol ?? undefined} autoFocus={!q} />
      {q && <VolumeTabs volumes={volumes} current={vol} withAll hrefOf={qs} />}

      {!q && <p className="text-sm text-gray-600">찾을 낱말을 넣어 주세요. 여러 낱말은 모두 들어 있는 절을 찾습니다.</p>}

      {facilities.length > 0 && (
        <section aria-label="시설" className="space-y-2">
          <p className="text-xs font-semibold text-gray-600">시설 {facilities.length}곳</p>
          {facilities.map((f) => (
            <FacilitySummary key={f.code} f={f} type={typeByKey.get(f.type_key)} />
          ))}
        </section>
      )}

      {term && (
        <section aria-label="용어" className="rounded-card border border-primary-100 bg-primary-50 px-4 py-3">
          <p className="flex items-center gap-1.5 text-sm font-bold text-gray-900">
            <BookMarked size={16} aria-hidden="true" /> {term.term}
            {term.alt ? <span className="font-normal text-gray-600">({term.alt})</span> : null}
          </p>
          {term.defs.slice(0, 2).map((d, i) => (
            <p key={i} className="mt-1 text-sm leading-6 text-gray-800">
              {d.d}{' '}
              <Link href={sectionHref(d.id)} className="text-primary-700 underline underline-offset-2 whitespace-nowrap">
                {d.id.split('-')[0]}편 {d.id.split('-').slice(1).join('-')}
              </Link>
            </p>
          ))}
        </section>
      )}

      {numbered.length > 0 && (
        <section aria-label="절 번호" className="flex flex-wrap gap-2">
          {numbered.map((s) => (
            <Link
              key={s.id}
              href={sectionHref(s.id)}
              className="inline-flex items-center gap-1.5 rounded-full border border-gray-300 bg-white px-3 py-1.5 text-sm hover:border-primary-600"
            >
              <Hash size={13} aria-hidden="true" /> {s.volume_id}편 {s.num} {s.title}
            </Link>
          ))}
        </section>
      )}

      {q && (
        <section aria-label="검색 결과">
          <p className="text-sm text-gray-700">
            ‘{q}’ 들어 있는 절 <strong>{result.hits.length}</strong>개
            {result.hits.length >= 60 ? ' (앞 60개)' : ''}
          </p>
          {result.hits.length === 0 ? (
            <p className="mt-3 rounded-card border border-gray-200 bg-white px-4 py-6 text-center text-gray-600">
              찾는 낱말이 들어 있는 절이 없습니다. 낱말을 줄이거나 다른 표기로 찾아보세요.
            </p>
          ) : (
            <ol className="mt-3 space-y-2">
              {result.hits.map((h) => (
                <li key={h.id}>
                  <Link
                    href={sectionHref(h.id)}
                    className="block rounded-card border border-gray-200 bg-white px-4 py-3 hover:border-primary-600"
                  >
                    <p className="text-xs text-gray-600">
                      제{h.volume_id}편 {volName.get(h.volume_id)}
                      {h.print_page ? ` · p.${h.print_page}` : ''}
                    </p>
                    <p className="mt-0.5 font-semibold text-gray-900">
                      <span className="tabular-nums text-primary-700 mr-1.5">{h.num}</span>
                      <span dangerouslySetInnerHTML={{ __html: mark(h.title, result.terms) }} />
                    </p>
                    <p
                      className="mt-1 text-[13px] leading-relaxed text-gray-700 line-clamp-2"
                      dangerouslySetInnerHTML={{ __html: mark(h.snippet, result.terms) }}
                    />
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  )
}
