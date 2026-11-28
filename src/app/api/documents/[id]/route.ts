import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getUserRole } from '@/lib/supabase/auth'
import { deleteR2Object } from '@/lib/r2/client'
import { canManageDocument, canViewDocument } from '@/lib/documents/access'
import type { Document } from '@/types/database.types'

async function load(id: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { user: null, doc: null }
  const { data } = await createAdminClient().from('documents').select('*').eq('id', id).maybeSingle()
  return { user, doc: (data as Document | null) ?? null }
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { user, doc } = await load(id)
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })

  // 남의 개인 문서는 존재 여부도 알리지 않는다.
  if (!doc || !canViewDocument(doc, user.id)) {
    return NextResponse.json({ error: '문서를 찾을 수 없습니다.' }, { status: 404 })
  }
  return NextResponse.json({ document: doc })
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { user, doc } = await load(id)
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })

  const role = await getUserRole(user.id)
  if (!doc || !canViewDocument(doc, user.id)) {
    return NextResponse.json({ error: '문서를 찾을 수 없습니다.' }, { status: 404 })
  }
  if (!canManageDocument(doc, user.id, role)) {
    return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 })
  }

  // 원본 파일 삭제. 실패해도 목록에서는 지운다(사용자가 직접 지운 경우 다시 쓸 일이 없다).
  try {
    await deleteR2Object(doc.r2_key)
  } catch {
    /* R2 삭제 실패는 무시 */
  }

  // 조각은 ON DELETE CASCADE 로 함께 지워진다.
  const { error } = await createAdminClient().from('documents').delete().eq('id', id)
  if (error) return NextResponse.json({ error: '삭제 중 오류가 발생했습니다.' }, { status: 500 })

  return NextResponse.json({ success: true })
}
