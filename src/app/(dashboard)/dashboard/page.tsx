export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowRight, BookOpen } from 'lucide-react'
import { getCurrentUser, getCurrentProfile } from '@/lib/supabase/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { Header } from '@/components/layout/Header'
import { Badge } from '@/components/ui/Badge'
import { historyCutoff } from '@/lib/ask/history'
import { AskPanel, type RecentQuestion } from '@/components/ai/AskPanel'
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

/** 같은 질문을 여러 번 한 경우 한 번만 보여준다. */
function dedupeRecent(rows: RecentQuestion[], limit: number): RecentQuestion[] {
  const seen = new Set<string>()
  const out: RecentQuestion[] = []
  for (const r of rows) {
    const key = r.question.replace(/\s+/g, '')
    if (seen.has(key)) continue
    seen.add(key)
    out.push(r)
    if (out.length >= limit) break
  }
  return out
}

/**
 * 첫 화면 = AI 질문.
 * 질문 창 → 답변·근거 → 내 최근 질문 → 주제별 가이드 순서로 한 화면에 둔다.
 */
export default async function AskHomePage({ searchParams }: { searchParams?: { q?: string; h?: string } }) {
  const [user, profile] = await Promise.all([getCurrentUser(), getCurrentProfile()])
  if (!user) redirect('/login')

  // 모든 조회는 로그인 사용자 id 로 범위를 좁힌 관리 클라이언트로 한다.
  const db = createAdminClient()
  const nowIso = new Date().toISOString()

  const [shared, mine, recentRes, topicsRes] = await Promise.all([
    db.from('documents').select('id', { count: 'exact', head: true }).eq('scope', 'shared').eq('status', 'ready'),
    db
      .from('documents')
      .select('id', { count: 'exact', head: true })
      .eq('scope', 'personal')
      .eq('user_id', user.id)
      .eq('status', 'ready')
      .gt('expires_at', nowIso),
    db
      .from('qa_logs')
      .select('id, question, created_at')
      .eq('user_id', user.id)
      .in('status', ['success', 'empty'])
      .gt('created_at', historyCutoff()) // 기록은 30일 동안만 보인다
      .order('created_at', { ascending: false })
      .limit(20),
    db.from('legal_topics').select('id, category, title, ord').order('ord', { ascending: true }),
  ])

  const recent = dedupeRecent((recentRes.data ?? []) as RecentQuestion[], 5)
  const topics = (topicsRes.data ?? []) as TopicRow[]
  const grouped = CATEGORY_ORDER.map((cat) => ({
    cat,
    list: topics.filter((t) => t.category === cat),
  })).filter((g) => g.list.length > 0)

  const userName = profile?.full_name || user.email?.split('@')[0] || '사용자'

  return (
    <div>
      <Header title="AI 질문" rightLabel="한국농어촌공사 기후대응처" subtitle="기술박사의 농공노트" />
      <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <AskPanel
          key={`${searchParams?.q ?? ''}|${searchParams?.h ?? ''}`}
          userName={userName}
          sharedCount={shared.count ?? 0}
          myCount={mine.count ?? 0}
          recent={recent}
          initialQuestion={searchParams?.q ?? ''}
          initialHistoryId={searchParams?.h}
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
                  <ul className="mt-2 grid gap-2 sm:grid-cols-2">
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
