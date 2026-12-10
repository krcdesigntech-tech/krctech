import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { isVerifiedAccount } from '@/lib/supabase/auth'
import { recordExam4Session } from '@/lib/exam4/queries'
import type { ExamYear } from '@/lib/exam4/types'

const schema = z.object({
  mode: z.enum(['smart_review', 'subject', 'wrong', 'bookmark', 'interleaved', 'mock']),
  examYear: z.union([z.literal(2025), z.literal(2026)]),
  subjectId: z.string().regex(/^[a-z]{2,16}$/).nullable().optional(),
  totalCount: z.number().int().min(1).max(600),
  correctCount: z.number().int().min(0).max(600),
  durationSec: z.number().int().min(0).max(86400),
})

/**
 * POST /api/exam4/session — 완료한 학습·모의고사 세션 기록.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })
  if (!(await isVerifiedAccount(user.id))) {
    return NextResponse.json({ error: '본인확인이 필요합니다.' }, { status: 403 })
  }

  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 })

  try {
    const session = await recordExam4Session({
      userId: user.id,
      mode: parsed.data.mode,
      examYear: parsed.data.examYear as ExamYear,
      subjectId: parsed.data.subjectId ?? null,
      totalCount: parsed.data.totalCount,
      correctCount: Math.min(parsed.data.correctCount, parsed.data.totalCount),
      durationSec: parsed.data.durationSec,
    })
    return NextResponse.json({ success: true, session })
  } catch {
    return NextResponse.json({ error: '세션 기록을 저장하지 못했습니다.' }, { status: 500 })
  }
}
