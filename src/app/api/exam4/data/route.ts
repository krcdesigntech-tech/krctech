import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isVerifiedAccount } from '@/lib/supabase/auth'
import {
  getExam4QuestionsByYear,
  listUserExam4Progress,
  listUserExam4Sessions,
} from '@/lib/exam4/queries'
import type { ExamYear } from '@/lib/exam4/types'

/**
 * GET /api/exam4/data?year=2026 — 해당 연도 전체 문항 + 현재 계정의 학습 진행 + 최근 세션 조회.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })
  if (!(await isVerifiedAccount(user.id))) {
    return NextResponse.json({ error: '본인확인이 필요합니다.' }, { status: 403 })
  }

  const rawYear = Number(request.nextUrl.searchParams.get('year') ?? '2026')
  const year: ExamYear = rawYear === 2025 ? 2025 : 2026

  try {
    const [questions, progress, sessions] = await Promise.all([
      getExam4QuestionsByYear(year),
      listUserExam4Progress(user.id, year),
      listUserExam4Sessions(user.id, 60),
    ])
    return NextResponse.json({ year, questions, progress, sessions })
  } catch {
    return NextResponse.json({ error: '3급TEST 데이터를 불러오지 못했습니다.' }, { status: 500 })
  }
}
