export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { Header } from '@/components/layout/Header'
import { Card } from '@/components/ui/Card'
import { getCurrentUser } from '@/lib/supabase/auth'
import {
  getExam4QuestionsByYear,
  listUserExam4Progress,
  listUserExam4Sessions,
} from '@/lib/exam4/queries'
import { Exam4Workspace } from '@/components/exam4/Exam4Workspace'
import type { Exam4Progress, Exam4Question, Exam4Session, ExamYear } from '@/lib/exam4/types'

/**
 * 3급TEST — 한국농어촌공사 3급 승진시험 사전공개문제 셀프 학습 워크스페이스.
 * 간격반복(Leitner 5단계) · 메타인지 확신도(CBM) · 오답노트 · 교차학습 · 실전 CBT 모의고사.
 */
export default async function Exam4Page({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>
}) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams])
  if (!user) redirect('/login')

  const initialYear: ExamYear = params.year === '2025' ? 2025 : 2026

  const [questionsRes, progress, sessions] = await Promise.all([
    getExam4QuestionsByYear(initialYear)
      .then((data) => ({ data, error: null as string | null }))
      .catch((e: Error) => ({ data: [] as Exam4Question[], error: e.message })),
    listUserExam4Progress(user.id, initialYear).catch(() => [] as Exam4Progress[]),
    listUserExam4Sessions(user.id, 60).catch(() => [] as Exam4Session[]),
  ])

  if (questionsRes.error || questionsRes.data.length === 0) {
    return (
      <div>
        <Header title="3급TEST" subtitle="3급 승진시험 사전공개문제 셀프 학습" />
        <div className="max-w-[820px] mx-auto px-4 sm:px-6 py-8">
          <Card padding="lg" className="text-center">
            <p className="font-semibold text-gray-900">3급TEST 문제 데이터를 준비하고 있습니다.</p>
            <p className="text-sm text-gray-600 mt-1">잠시 후 다시 확인해 주세요.</p>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div>
      <Header title="3급TEST" subtitle="3급 승진시험 사전공개문제 · 간격반복 셀프 학습" />
      <Exam4Workspace
        initialYear={initialYear}
        initialQuestions={questionsRes.data}
        initialProgress={progress}
        initialSessions={sessions}
      />
    </div>
  )
}
