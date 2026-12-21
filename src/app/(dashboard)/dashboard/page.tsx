export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { unstable_cache } from 'next/cache'
import { ArrowRight, BookOpen } from 'lucide-react'
import { getCurrentProfile, getCurrentUser } from '@/lib/supabase/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { Header } from '@/components/layout/Header'
import { Badge } from '@/components/ui/Badge'
import { AskPanel } from '@/components/ai/AskPanel'
import { DAILY_ASK_LIMIT, getAskUsed, remainingAsks } from '@/lib/ask/quota'
import type { LegalCategory } from '@/types/law.types'

const CATEGORY_ORDER: LegalCategory[] = [
  '비용', '계획', '문화유산', '환경', '재해', '개발', '안전', '군사', '건축', '해양', '참고',
]

const CATEGORY_LABEL: Record<LegalCategory, string> = {
  비용: '비용 관련',
  계획: '계획',
  문화유산: '문화유산',
  환경: '환경',
  재해: '재해',
  개발: '개발',
  안전: '안전',
  군사: '군사',
  건축: '건축',
  해양: '해양',
  참고: '참고사항',
}

interface TopicRow {
  id: string
  category: LegalCategory
  title: string
  ord: number
}

/** 주제별 가이드 목록은 자주 바뀌지 않으므로 1시간 캐시한다. */
const listLegalTopics = unstable_cache(
  async (): Promise<TopicRow[]> => {
    const { data } = await createAdminClient()
      .from('legal_topics')
      .select('id, category, title, ord')
      .order('ord', { ascending: true })
    return (data ?? []) as TopicRow[]
  },
  ['legal-topics-list'],
  { revalidate: 3600, tags: ['legal-topics'] }
)

/**
 * 첫 화면 = AI 질문.
 * 질문 창 → 답변·근거 → 내 최근 질문 → 주제별 가이드 순서로 한 화면에 둔다.
 */
export default async function AskHomePage({ searchParams }: { searchParams?: { q?: string; h?: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  // 모든 조회는 로그인 사용자 id 로 범위를 좁힌 관리 클라이언트로 한 번에 병렬 실행한다.
  const db = createAdminClient()
  const nowIso = new Date().toISOString()

  const [shared, mine, topics, profile, askUsed] = await Promise.all([
    db.from('documents').select('id', { count: 'exact', head: true }).eq('scope', 'shared').eq('status', 'ready'),
    db
      .from('documents')
      .select('id', { count: 'exact', head: true })
      .eq('scope', 'personal')
      .eq('user_id', user.id)
      .eq('status', 'ready')
      .gt('expires_at', nowIso),
    listLegalTopics(),
    getCurrentProfile(),
    getAskUsed(user.id).catch(() => 0),
  ])

  // 오늘 남은 질문 횟수. 관리자는 제한이 없다(null).
  const askRemaining = profile?.role === 'admin' ? null : remainingAsks(askUsed)

  const grouped = CATEGORY_ORDER.map((cat) => ({
    cat,
    list: topics.filter((t) => t.category === cat),
  })).filter((g) => g.list.length > 0)


  return (
    <div>
      <Header title="농공AI" rightLabel="한국농어촌공사 기후대응처" subtitle="기술박사의 농공노트" />
      <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-7 sm:py-9">
        <AskPanel
          key={`${searchParams?.q ?? ''}|${searchParams?.h ?? ''}`}
          sharedCount={shared.count ?? 0}
          myCount={mine.count ?? 0}
          initialQuestion={searchParams?.q ?? ''}
          initialHistoryId={searchParams?.h}
          askRemaining={askRemaining}
          askLimit={DAILY_ASK_LIMIT}
        />

        {/* 주제별 가이드 — 질문이 떠오르지 않을 때 훑어보는 목록 */}
        {grouped.length > 0 && (
          <section aria-labelledby="guide-heading" className="mt-10">
            <h2 id="guide-heading" className="flex items-center gap-2 text-base font-bold text-gray-900">
              <BookOpen size={17} className="text-gray-500" aria-hidden="true" />
              주제별 가이드
            </h2>
            <p className="mt-1 text-sm text-gray-600">업무 항목별로 관련 법령을 정리한 안내입니다.</p>
            <div className="mt-4 space-y-5">
              {grouped.map(({ cat, list }) => (
                <div key={cat}>
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                    {CATEGORY_LABEL[cat]}
                    <Badge>{list.length}</Badge>
                  </h3>
                  <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {list.map((t) => (
                      <li key={t.id}>
                        <Link
                          href={`/legal/${t.id}`}
                          className="group flex items-center justify-between gap-3 px-4 py-3 rounded-lg border border-gray-200 bg-white hover:border-primary-600 transition-colors"
                        >
                          <span className="text-[15px] text-gray-900 line-clamp-1">{t.title}</span>
                          <ArrowRight
                            size={15}
                            className="shrink-0 text-gray-400 group-hover:text-primary-700"
                            aria-hidden="true"
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
