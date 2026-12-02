export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/supabase/auth'
import { Header } from '@/components/layout/Header'
import { HistoryList } from '@/components/ai/HistoryList'
import { HISTORY_DAYS, listHistory, type HistoryItem } from '@/lib/ask/history'

/** 내 질문 기록 — AI 질문과 답변을 30일 동안 다시 볼 수 있다. */
export default async function HistoryPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  let items: HistoryItem[] = []
  let failed = false
  try {
    items = await listHistory(user.id)
  } catch {
    failed = true
  }

  return (
    <div>
      <Header title="질문 기록" subtitle={`AI 질문과 답변을 ${HISTORY_DAYS}일 동안 보관합니다`} />
      <div className="max-w-[820px] mx-auto px-4 sm:px-6 py-6">
        <HistoryList initialItems={items} loadFailed={failed} retentionDays={HISTORY_DAYS} />
      </div>
    </div>
  )
}
