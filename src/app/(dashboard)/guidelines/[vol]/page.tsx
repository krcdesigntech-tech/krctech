export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { clsx } from 'clsx'
import { createClient } from '@/lib/supabase/server'
import { getToc, listVolumes, VOLUME_BLURB } from '@/lib/guidelines/queries'
import { VolumeTabs } from '@/components/guidelines/VolumeTabs'
import { GuidelineSearchForm } from '@/components/guidelines/GuidelineSearchForm'
import { SetupNotice } from '@/components/guidelines/SetupNotice'

export default async function VolumeTocPage({ params }: { params: { vol: string } }) {
  const id = Number(params.vol)
  if (!Number.isInteger(id) || id < 1) notFound()
  const db = await createClient()
  let volumes, toc
  try {
    ;[volumes, toc] = await Promise.all([listVolumes(db), getToc(db, id)])
  } catch (e) {
    return <SetupNotice message={(e as Error).message} />
  }
  const vol = volumes.find((v) => v.id === id)
  if (!vol) notFound()

  // 장(level 1)마다 묶는다
  const chapters: Array<{ head: (typeof toc)[number]; items: typeof toc }> = []
  for (const s of toc) {
    if (s.level === 1 || !chapters.length) chapters.push({ head: s, items: [] })
    else chapters[chapters.length - 1].items.push(s)
  }

  return (
    <div className="max-w-container mx-auto px-4 sm:px-6 py-6 space-y-5">
      <VolumeTabs volumes={volumes} current={id} hrefOf={(v) => `/guidelines/${v}`} />
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900">
            제{vol.id}편 {vol.name}
          </h2>
          <p className="text-sm text-gray-600">
            {vol.edition_year}년판 · {VOLUME_BLURB[vol.id]} · 절 {vol.section_count}
          </p>
        </div>
        <div className="sm:w-[360px]">
          <GuidelineSearchForm volumeId={vol.id} />
        </div>
      </div>

      <ol className="space-y-3">
        {chapters.map(({ head, items }) => (
          <li key={head.id} className="rounded-card border border-gray-200 bg-white">
            <Link
              href={`/guidelines/s/${encodeURIComponent(head.id)}`}
              className="flex items-baseline justify-between gap-3 px-4 py-3 border-b border-gray-200 hover:bg-gray-100/60 rounded-t-card"
            >
              <span className="font-bold text-gray-900">
                {head.num} {head.title}
              </span>
              {head.print_page ? <span className="text-xs text-gray-500 shrink-0">p.{head.print_page}</span> : null}
            </Link>
            {items.length > 0 && (
              <ul className="py-1.5">
                {items.map((s) => (
                  <li key={s.id}>
                    <Link
                      href={`/guidelines/s/${encodeURIComponent(s.id)}`}
                      className={clsx(
                        'flex items-baseline justify-between gap-3 py-1.5 pr-4 text-[15px] hover:bg-gray-100/60',
                        s.level === 2 ? 'pl-4 font-medium text-gray-900' : s.level === 3 ? 'pl-8 text-gray-800' : 'pl-12 text-gray-700 text-sm'
                      )}
                    >
                      <span>
                        <span className="tabular-nums text-gray-600 mr-1.5">{s.num}</span>
                        {s.title}
                      </span>
                      {s.print_page ? <span className="text-xs text-gray-500 shrink-0">p.{s.print_page}</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
