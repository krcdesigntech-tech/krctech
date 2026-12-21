export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowRight, Building2, MessageSquareText } from 'lucide-react'
import { clsx } from 'clsx'
import { chapterRun, childrenOf, searchTerms } from '@/lib/guidelines/queries'
import {
  getCachedFacilityTypes,
  getCachedSection,
  getCachedToc,
  getCachedVolumes,
} from '@/lib/guidelines/cached'
import { pageLabel, sectionPageRange } from '@/lib/guidelines/pages'
import { SectionBlocks } from '@/components/guidelines/SectionBlocks'
import { PdfPagePane } from '@/components/guidelines/PdfPagePane'
import { RecordRecent } from '@/components/guidelines/RecentSections'
import { SetupNotice } from '@/components/guidelines/SetupNotice'
import type { TocEntry } from '@/lib/guidelines/types'

const href = (s: Pick<TocEntry, 'id'>) => `/guidelines/s/${encodeURIComponent(s.id)}`

export async function generateMetadata({ params }: { params: { id: string } }) {
  const s = await getCachedSection(decodeURIComponent(params.id)).catch(() => null)
  return { title: s ? `${s.num} ${s.title} — 조사설계실무요령` : '조사설계실무요령' }
}

export default async function SectionPage({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams?: { q?: string }
}) {
  const id = decodeURIComponent(params.id)
  let section
  try {
    section = await getCachedSection(id)
  } catch (e) {
    return <SetupNotice message={(e as Error).message} />
  }
  if (!section) notFound()

  const [volumes, toc, facilityTypes] = await Promise.all([
    getCachedVolumes(),
    getCachedToc(section.volume_id),
    getCachedFacilityTypes().catch(() => []),
  ])
  const vol = volumes.find((v) => v.id === section.volume_id) ?? null
  const at = toc.findIndex((s) => s.id === section.id)
  const prev = at > 0 ? toc[at - 1] : null
  const next = at >= 0 && at < toc.length - 1 ? toc[at + 1] : null
  const run = chapterRun(toc, section)
  const chapter = run[0] ?? null
  const kids = section.blocks.length ? [] : childrenOf(toc, section)
  const terms = searchTerms(searchParams?.q ?? '')

  // 원문 쪽: 절 시작 ~ 다음 절 시작(쪽 정보가 있는 첫 절)
  const nextPdf = toc.slice(at + 1).find((s) => s.pdf_page)?.pdf_page ?? null
  const pages = sectionPageRange(section.pdf_page, nextPdf, vol?.pdf_pages ?? null)
  const printOffset =
    section.pdf_page && section.print_page && !section.pdf_approx ? section.pdf_page - section.print_page : null
  const labelOf = (p: number) => pageLabel(section, p)

  // 이 장·절을 설계 기준으로 쓰는 시설 종류
  const relatedTypes = facilityTypes.filter((t) =>
    t.guide_section_ids.some((g) => g === section.id || g === chapter?.id)
  )

  const breadcrumb = [
    { label: `제${section.volume_id}편 ${vol?.name ?? ''}`, href: `/guidelines/${section.volume_id}` },
    ...(chapter && chapter.id !== section.id ? [{ label: `${chapter.num} ${chapter.title}`, href: href(chapter) }] : []),
  ]
  const askQuestion = `조사설계실무요령 ${section.num} ${section.title}의 핵심 기준은?`

  const tocNav = (
    <nav aria-label="이 장의 목차">
      <ul className="space-y-0.5 text-sm">
        {run.map((s) => (
          <li key={s.id}>
            <Link
              href={href(s)}
              aria-current={s.id === section.id ? 'page' : undefined}
              className={clsx(
                'block rounded px-2 py-1 leading-snug',
                s.level === 1 ? 'font-semibold' : s.level === 2 ? 'pl-3' : s.level === 3 ? 'pl-6 text-[13px]' : 'pl-9 text-[13px]',
                s.id === section.id ? 'bg-primary-light text-primary-700 font-semibold' : 'text-gray-700 hover:bg-gray-100'
              )}
            >
              {s.num} {s.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6">
      <RecordRecent id={section.id} label={`${section.volume_id}편 ${section.num} ${section.title}`} />
      <div className="grid gap-5 xl:gap-6 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[220px_minmax(0,1fr)_360px] 2xl:grid-cols-[240px_minmax(0,1fr)_400px]">
        <aside className="hidden xl:block">
          <div className="sticky top-4 max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto pr-1">{tocNav}</div>
        </aside>

        <article className="min-w-0">
          <nav aria-label="위치" className="text-sm text-gray-600 flex flex-wrap items-center gap-x-1.5">
            {breadcrumb.map((b, i) => (
              <span key={b.href} className="flex items-center gap-1.5">
                {i > 0 && <span aria-hidden="true">›</span>}
                <Link href={b.href} className="hover:text-primary-700 hover:underline underline-offset-2">
                  {b.label}
                </Link>
              </span>
            ))}
          </nav>
          <h2 className="mt-1.5 text-2xl font-bold text-gray-900 leading-snug">
            <span className="text-primary-700 mr-2 tabular-nums">{section.num}</span>
            {section.title}
          </h2>
          <p className="mt-1 text-xs text-gray-600">
            {section.print_page ? `원문 p.${section.print_page}` : section.pdf_page ? `PDF ${section.pdf_page}쪽` : ''}
            {section.pdf_approx ? ' (쪽 위치 추정)' : ''}
          </p>

          <details className="xl:hidden mt-3 rounded-card border border-gray-200 bg-white">
            <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-gray-800">이 장의 목차</summary>
            <div className="px-2 pb-3">{tocNav}</div>
          </details>

          <div className="lg:hidden mt-4">
            {pages.length > 0 && vol && (
              <PdfPagePane
                volumeId={vol.id}
                pages={pages}
                printOffset={printOffset}
                startPage={section.pdf_page!}
                volumePages={vol.pdf_pages}
                pageW={vol.page_w}
                pageH={vol.page_h}
              />
            )}
          </div>

          <div className="mt-5">
            {section.blocks.length > 0 ? (
              <SectionBlocks
                blocks={section.blocks}
                pdfBlocks={section.pdf_blocks}
                pdfPage={pages.length ? section.pdf_page : null}
                pageLabelOf={labelOf}
                terms={terms}
              />
            ) : kids.length > 0 ? (
              <ul className="rounded-card border border-gray-200 bg-white divide-y divide-gray-200">
                {kids.map((k) => (
                  <li key={k.id}>
                    <Link href={href(k)} className="flex justify-between gap-3 px-4 py-3 hover:bg-gray-100/60">
                      <span>
                        <span className="tabular-nums text-gray-600 mr-1.5">{k.num}</span>
                        <span className="font-medium text-gray-900">{k.title}</span>
                      </span>
                      {k.print_page ? <span className="text-xs text-gray-500">p.{k.print_page}</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-gray-600">이 절에는 본문이 없습니다. 원문 쪽을 확인하세요.</p>
            )}
          </div>

          {relatedTypes.length > 0 && (
            <div className="mt-8 rounded-card border border-gray-200 bg-surface-card/40 px-4 py-3">
              <p className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">
                <Building2 size={16} aria-hidden="true" /> 이 기준을 쓰는 시설 둘러보기
              </p>
              <p className="mt-2 flex flex-wrap gap-2">
                {relatedTypes.map((t) => (
                  <Link
                    key={t.key}
                    href={`/guidelines/facilities?type=${encodeURIComponent(t.key)}`}
                    className="text-sm px-3 py-1.5 rounded-full border border-gray-300 bg-white hover:border-primary-600 hover:text-primary-700"
                  >
                    {t.label} {t.facility_count.toLocaleString('ko-KR')}곳
                  </Link>
                ))}
              </p>
            </div>
          )}

          <div className="mt-6">
            <Link
              href={`/dashboard?q=${encodeURIComponent(askQuestion)}`}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-700 hover:underline underline-offset-2"
            >
              <MessageSquareText size={16} aria-hidden="true" /> 이 절에 대해 AI 에게 묻기
            </Link>
          </div>

          <nav aria-label="앞뒤 절" className="mt-8 grid gap-3 sm:grid-cols-2 border-t border-gray-200 pt-5">
            {prev ? (
              <Link href={href(prev)} prefetch={true} className="rounded-card border border-gray-200 bg-white px-4 py-3 hover:border-primary-600">
                <span className="flex items-center gap-1 text-xs text-gray-600">
                  <ArrowLeft size={13} aria-hidden="true" /> 앞 절
                </span>
                <span className="block mt-0.5 text-sm font-medium text-gray-900">
                  {prev.num} {prev.title}
                </span>
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link
                href={href(next)}
                prefetch={true}
                className="rounded-card border border-gray-200 bg-white px-4 py-3 text-right hover:border-primary-600"
              >
                <span className="flex items-center justify-end gap-1 text-xs text-gray-600">
                  다음 절 <ArrowRight size={13} aria-hidden="true" />
                </span>
                <span className="block mt-0.5 text-sm font-medium text-gray-900">
                  {next.num} {next.title}
                </span>
              </Link>
            )}
          </nav>
        </article>

        <aside className="hidden lg:block">
          <div className="sticky top-4">
            {pages.length > 0 && vol ? (
              <PdfPagePane
                volumeId={vol.id}
                pages={pages}
                printOffset={printOffset}
                startPage={section.pdf_page!}
                volumePages={vol.pdf_pages}
                pageW={vol.page_w}
                pageH={vol.page_h}
              />
            ) : (
              <p className="text-sm text-gray-600">이 절은 원문 쪽 정보가 없습니다.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
