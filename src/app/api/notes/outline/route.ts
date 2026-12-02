import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getNoteOutline, listBookmarkedAnchors, listReadAnchors } from '@/lib/notes/queries'

/**
 * GET /api/notes/outline?book=<bookId> — 기술사노트 한 책의 목차 + 본인 읽음·북마크 목록.
 * 책 탭 전환과 백그라운드 프리페치에 쓰인다. 목차는 서버 캐시에서 바로 나온다.
 */
export async function GET(request: NextRequest) {
  const bookId = request.nextUrl.searchParams.get('book') ?? ''
  if (!/^[a-z0-9]{1,16}$/.test(bookId)) {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 })
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })

  try {
    const [outline, readAnchors, bookmarkedAnchors] = await Promise.all([
      getNoteOutline(bookId),
      listReadAnchors(user.id, bookId).catch(() => [] as string[]),
      listBookmarkedAnchors(user.id, bookId).catch(() => [] as string[]),
    ])
    return NextResponse.json(
      { chapters: outline.chapters, lectures: outline.lectures, readAnchors, bookmarkedAnchors },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch {
    return NextResponse.json({ error: '목차를 불러오지 못했습니다.' }, { status: 500 })
  }
}
