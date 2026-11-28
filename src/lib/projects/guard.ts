import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getUserRole } from '@/lib/supabase/auth'
import { isMissingProjectSchema } from './conditions'

export async function requireUser() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { user: null, response: NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 }) }
  return { user, response: null }
}

export async function requireAdmin() {
  const gate = await requireUser()
  if (!gate.user) return gate
  const role = await getUserRole(gate.user.id)
  if (role !== 'admin') {
    return { user: null, response: NextResponse.json({ error: '관리자만 할 수 있습니다.' }, { status: 403 }) }
  }
  return gate
}

export function dbError(error: { code?: string; message?: string }) {
  if (isMissingProjectSchema(error)) {
    return NextResponse.json(
      {
        setupRequired: true,
        error: '운영 데이터베이스에 사업·인허가 테이블이 아직 없습니다. 00019부터 00023까지 적용해야 합니다.',
      },
      { status: 503 }
    )
  }
  return NextResponse.json({ error: error.message }, { status: 500 })
}

export async function ownedProject(db: SupabaseClient, projectId: string, userId: string) {
  const { data, error } = await db
    .from('projects')
    .select('id, user_id, name, description, project_type, status, created_at, updated_at')
    .eq('id', projectId)
    .eq('user_id', userId)
    .maybeSingle()
  return { project: data, error }
}

export function adminDb() {
  return createAdminClient()
}
