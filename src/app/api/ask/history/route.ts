import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { deleteHistory, listHistory } from '@/lib/ask/history'

async function currentUserId() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user?.id ?? null
}

/** GET /api/ask/history?search= — 내 질문 기록(최근 30일). */
export async function GET(request: NextRequest) {
  const userId = await currentUserId()
  if (!userId) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })
  try {
    const search = new URL(request.url).searchParams.get('search') ?? undefined
    return NextResponse.json({ items: await listHistory(userId, { search }) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: '기록을 불러오지 못했습니다.' }, { status: 500 })
  }
}

/** DELETE /api/ask/history — 내 질문 기록 전부 삭제. */
export async function DELETE() {
  const userId = await currentUserId()
  if (!userId) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })
  try {
    return NextResponse.json({ success: true, deleted: await deleteHistory(userId) })
  } catch {
    return NextResponse.json({ error: '기록을 지우지 못했습니다.' }, { status: 500 })
  }
}
