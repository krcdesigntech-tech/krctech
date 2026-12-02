import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { setNotesRead } from '@/lib/notes/queries'

const schema = z.object({
  bookId: z.string().regex(/^[a-z0-9]{1,16}$/),
  // 한 항목 또는 한 장의 여러 항목
  anchors: z.array(z.string().regex(/^[\w-]{1,40}$/)).min(1).max(2000),
  read: z.boolean(),
})

/**
 * POST /api/notes/read { bookId, anchors, read } — 기술사노트 읽음 표시를 켜거나 끈다.
 * 항상 로그인한 본인의 표시만 바꾼다.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })

  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 })

  try {
    const { bookId, anchors, read } = parsed.data
    const changed = await setNotesRead(user.id, bookId, anchors, read)
    return NextResponse.json({ success: true, changed })
  } catch {
    return NextResponse.json({ error: '읽음 표시를 저장하지 못했습니다.' }, { status: 500 })
  }
}
