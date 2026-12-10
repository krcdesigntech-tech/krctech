import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { isVerifiedAccount } from '@/lib/supabase/auth'
import { resetUserExam4Progress, updateExam4ProgressMeta } from '@/lib/exam4/queries'
import type { ExamYear } from '@/lib/exam4/types'

const patchSchema = z.object({
  questionId: z.string().regex(/^202[56]-[a-z]+-\d{3}$/),
  bookmarked: z.boolean().optional(),
  wrongReason: z.enum(['concept', 'trap', 'memory', 'mistake']).nullable().optional(),
  note: z.string().max(400).optional(),
})

/**
 * PATCH /api/exam4/progress — 북마크 · 오답 원인 · 내 한줄 메모 저장.
 */
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })
  if (!(await isVerifiedAccount(user.id))) {
    return NextResponse.json({ error: '본인확인이 필요합니다.' }, { status: 403 })
  }

  const parsed = patchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 })

  try {
    const progress = await updateExam4ProgressMeta({
      userId: user.id,
      questionId: parsed.data.questionId,
      bookmarked: parsed.data.bookmarked,
      wrongReason: parsed.data.wrongReason,
      note: parsed.data.note,
    })
    return NextResponse.json({ success: true, progress })
  } catch {
    return NextResponse.json({ error: '학습 메모를 저장하지 못했습니다.' }, { status: 500 })
  }
}

/**
 * DELETE /api/exam4/progress?year=2026&subject=nongchon — 선택한 연도/과목 기록 초기화.
 */
export async function DELETE(request: NextRequest) {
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
  const subject = request.nextUrl.searchParams.get('subject') || undefined
  if (subject && !/^[a-z]{2,16}$/.test(subject)) {
    return NextResponse.json({ error: '잘못된 과목 코드입니다.' }, { status: 400 })
  }

  try {
    await resetUserExam4Progress(user.id, year, subject)
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: '학습 기록을 초기화하지 못했습니다.' }, { status: 500 })
  }
}
