import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isVerifiedAccount } from '@/lib/supabase/auth'

/**
 * GET /api/notes/figure/{book}/{file} — 기술사노트 그림.
 *
 * 그림은 비공개 버킷에 있고, 로그인 + 본인확인을 마친 요청에만 내려준다.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ book: string; file: string }> }
) {
  const { book, file } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })
  if (!(await isVerifiedAccount(user.id))) {
    return NextResponse.json({ error: '본인확인이 필요합니다.', code: 'VERIFY_REQUIRED' }, { status: 403 })
  }

  // 경로 조작 방지: 정해진 모양의 이름만 받는다.
  if (!/^[a-z0-9]{1,16}$/.test(book) || !/^[\w.-]{1,80}\.(png|jpg|jpeg|webp|gif)$/i.test(file) || file.includes('..')) {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 })
  }

  const { data, error } = await createAdminClient().storage.from('exam-notes').download(`${book}/${file}`)
  if (error || !data) return NextResponse.json({ error: '그림을 찾을 수 없습니다.' }, { status: 404 })

  return new NextResponse(data.stream(), {
    headers: {
      'Content-Type': data.type || 'image/png',
      // 내용이 바뀌지 않는 그림이다. 사용자 브라우저에만 저장한다(공용 캐시 금지).
      'Cache-Control': 'private, max-age=604800, immutable',
    },
  })
}
