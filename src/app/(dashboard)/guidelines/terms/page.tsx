export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { Search } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { listTerms } from '@/lib/guidelines/queries'
import { SetupNotice } from '@/components/guidelines/SetupNotice'

/** 한글 초성 (가나다 묶음) */
const INITIALS = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ']
const MERGE: Record<string, string> = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' }
function initialOf(word: string): string {
  const c = word.charCodeAt(0)
  if (c >= 0xac00 && c <= 0xd7a3) {
    const i = INITIALS[Math.floor((c - 0xac00) / 588)]
    return MERGE[i] ?? i
  }
  return '기타'
}

const sectionLabel = (id: string) => {
  const [v, ...rest] = id.split('-')
  return `${v}편 ${rest.join('-').replace(/^ch(\d+)$/, '제$1장')}`
}

export default async function TermsPage({ searchParams }: { searchParams?: { q?: string } }) {
  const q = (searchParams?.q ?? '').trim()
  const db = await createClient()
  let terms
  try {
    terms = await listTerms(db)
  } catch (e) {
    return <SetupNotice message={(e as Error).message} />
  }
  const shown = q
    ? terms.filter((t) => t.term.includes(q) || (t.alt ?? '').includes(q) || t.defs.some((d) => d.d.includes(q)))
    : terms
  const groups = new Map<string, typeof terms>()
  for (const t of shown) {
    const k = initialOf(t.term)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(t)
  }

  return (
    <div className="max-w-[920px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900">용어 사전</h2>
          <p className="text-sm text-gray-600">실무요령 본문에 정의된 용어 {terms.length}개 — 정의가 나온 절로 이어집니다.</p>
        </div>
        <form method="get" role="search" className="sm:w-[300px]">
          <label htmlFor="term-q" className="sr-only">용어 찾기</label>
          <div className="flex items-center gap-2 h-10 px-3 rounded-btn border border-gray-300 bg-white focus-within:border-primary-600">
            <Search size={16} className="text-gray-500" aria-hidden="true" />
            <input
              id="term-q"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="용어 찾기"
              className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none"
            />
          </div>
        </form>
      </div>

      {!q && (
        <nav aria-label="초성" className="flex flex-wrap gap-1.5">
          {Array.from(groups.keys()).map((k) => (
            <a key={k} href={`#i-${k}`} className="h-8 min-w-8 px-2 inline-flex items-center justify-center rounded-btn border border-gray-300 bg-white text-sm hover:border-primary-600">
              {k}
            </a>
          ))}
        </nav>
      )}

      {shown.length === 0 && <p className="text-gray-600">‘{q}’ 와 맞는 용어가 없습니다.</p>}

      {Array.from(groups.entries()).map(([k, list]) => (
        <section key={k} id={`i-${k}`} aria-label={k} className="scroll-mt-4">
          <h3 className="text-sm font-bold text-primary-700 mb-2">{k}</h3>
          <dl className="rounded-card border border-gray-200 bg-white divide-y divide-gray-200">
            {list.map((t) => (
              <div key={t.term} id={`t-${t.term}`} className="px-4 py-3">
                <dt className="font-semibold text-gray-900">
                  {t.term}
                  {t.alt ? <span className="ml-1.5 text-sm font-normal text-gray-600">{t.alt}</span> : null}
                </dt>
                {t.defs.map((d, i) => (
                  <dd key={i} className="mt-1 text-[15px] leading-7 text-gray-800">
                    {d.d}{' '}
                    <Link
                      href={`/guidelines/s/${encodeURIComponent(d.id)}?q=${encodeURIComponent(t.term)}`}
                      className="text-sm text-primary-700 underline underline-offset-2 whitespace-nowrap"
                    >
                      {sectionLabel(d.id)}
                    </Link>
                  </dd>
                ))}
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  )
}
