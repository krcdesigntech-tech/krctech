import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getUserRole } from '@/lib/supabase/auth'
import { USER_MAX_DOCS, USER_TOTAL_LIMIT_BYTES } from '@/lib/documents/limits'
import { getPersonalUsage, isMissingScopeSchema } from '@/lib/documents/access'
import type { Document } from '@/types/database.types'

/**
 * GET /api/documents?tab=shared|mine&search=&category=
 *   shared: 관리자 공용 자료 (일반 사용자에게는 준비 완료된 것만)
 *   mine  : 내가 올린 개인 문서 중 만료 전인 것 + 사용량
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const tab = searchParams.get('tab') === 'mine' ? 'mine' : 'shared'
  const category = searchParams.get('category')
  const search = searchParams.get('search')?.trim()

  const db = createAdminClient()
  const isAdmin = (await getUserRole(user.id)) === 'admin'
  const nowIso = new Date().toISOString()

  let query = db.from('documents').select('*').order('created_at', { ascending: false }).limit(200)

  if (tab === 'mine') {
    query = query.eq('user_id', user.id).eq('scope', 'personal').gt('expires_at', nowIso)
  } else {
    query = query.eq('scope', 'shared')
    if (!isAdmin) query = query.eq('status', 'ready')
  }
  if (category) query = query.eq('category', category)
  if (search) query = query.ilike('original_name', `%${search.replace(/[%_]/g, '\\$&')}%`)

  const { data, error } = await query

  if (error) {
    // 00025 미적용 DB: 화면이 깨지지 않도록 빈 목록 + 안내 플래그.
    if (isMissingScopeSchema(error)) {
      return NextResponse.json({ documents: [], setupRequired: true })
    }
    return NextResponse.json({ error: '문서 목록을 불러오지 못했습니다.' }, { status: 500 })
  }

  const documents = (data ?? []) as Document[]

  if (tab === 'mine') {
    // 사용량은 검색어와 무관하게 전체 보유 문서 기준으로 계산한다.
    const usage = await getPersonalUsage(db, user.id).catch(() => null)
    return NextResponse.json({
      documents,
      usage: usage && {
        count: usage.count,
        bytes: usage.bytes,
        maxDocs: USER_MAX_DOCS,
        maxBytes: USER_TOTAL_LIMIT_BYTES,
      },
    })
  }

  return NextResponse.json({ documents })
}
