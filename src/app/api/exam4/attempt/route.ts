import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { isVerifiedAccount } from '@/lib/supabase/auth'
import { recordExam4Attempt } from '@/lib/exam4/queries'

const schema = z.object({
  questionId: z.string().regex(/^202[56]-[a-z]+-\d{3}$/),
  choice: z.enum(['a', 'b', 'c', 'd']),
  confidence: z.enum(['sure', 'unsure', 'guess']).default('sure'),
})

/**
 * POST /api/exam4/attempt — 문항 채점 + Leitner/확신도 간격반복 저장.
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
    const result = await recordExam4Attempt({
      userId: user.id,
      questionId: parsed.data.questionId,
      choice: parsed.data.choice,
      confidence: parsed.data.confidence,
    })
    return NextResponse.json({ success: true, ...result })
  } catch {
    return NextResponse.json({ error: '풀이 결과를 저장하지 못했습니다.' }, { status: 500 })
  }
}
