import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { deleteHistory, getHistoryItem } from '@/lib/ask/history'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function auth(params: Promise<{ id: string }>) {
  const { id } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return { id, userId: user?.id ?? null }
}

/** GET /api/ask/history/{id} — 저장된 질문·답변·근거 한 건(본인 것만). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id, userId } = await auth(params)
  if (!userId) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })
  if (!UUID.test(id)) return NextResponse.json({ error: '기록을 찾을 수 없습니다.' }, { status: 404 })
  try {
    const item = await getHistoryItem(userId, id)
    // 남의 기록이거나 보관 기간이 지난 기록은 있는지조차 알리지 않는다.
    if (!item) return NextResponse.json({ error: '기록을 찾을 수 없습니다.' }, { status: 404 })
    return NextResponse.json({ item }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: '기록을 불러오지 못했습니다.' }, { status: 500 })
  }
}

/** DELETE /api/ask/history/{id} — 기록 한 건 삭제(본인 것만). */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id, userId } = await auth(params)
  if (!userId) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })
  if (!UUID.test(id)) return NextResponse.json({ error: '기록을 찾을 수 없습니다.' }, { status: 404 })
  try {
    const deleted = await deleteHistory(userId, id)
    if (!deleted) return NextResponse.json({ error: '기록을 찾을 수 없습니다.' }, { status: 404 })
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: '기록을 지우지 못했습니다.' }, { status: 500 })
  }
}
