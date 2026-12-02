import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { setNoteBookmark } from '@/lib/notes/queries'

const schema = z.object({
  bookId: z.string().regex(/^[a-z0-9]{1,16}$/),
  anchor: z.string().regex(/^[\w-]{1,40}$/),
  bookmarked: z.boolean(),
})

/**
 * POST /api/notes/bookmark { bookId, anchor, bookmarked } — 기술사노트 다시 볼 문제(북마크) 토글.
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
    const { bookId, anchor, bookmarked } = parsed.data
    await setNoteBookmark(user.id, bookId, anchor, bookmarked)
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: '다시 보기 표시를 저장하지 못했습니다.' }, { status: 500 })
  }
}
