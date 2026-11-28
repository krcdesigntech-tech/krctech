import type { SupabaseClient } from '@supabase/supabase-js'
import type { Document, UserRole } from '@/types/database.types'
import { STALE_PROCESSING_MS, type PersonalUsage } from './limits'

/** 문서를 볼 수 있는가: 공용 자료는 누구나, 개인 문서는 본인만. */
export function canViewDocument(doc: Pick<Document, 'user_id' | 'scope'>, userId: string): boolean {
  return doc.scope === 'shared' || doc.user_id === userId
}

/** 문서를 지우거나 다시 처리할 수 있는가: 본인 것, 또는 관리자의 공용 자료. */
export function canManageDocument(
  doc: Pick<Document, 'user_id' | 'scope'>,
  userId: string,
  role: UserRole
): boolean {
  return doc.user_id === userId || (role === 'admin' && doc.scope === 'shared')
}

/** 만료 전 개인 문서 사용량. */
export async function getPersonalUsage(
  db: SupabaseClient,
  userId: string,
  now: Date = new Date()
): Promise<PersonalUsage> {
  const { data, error } = await db
    .from('documents')
    .select('file_size_bytes, status, updated_at')
    .eq('user_id', userId)
    .eq('scope', 'personal')
    .gt('expires_at', now.toISOString())
  if (error) throw new Error(error.message)

  const rows = (data ?? []) as Pick<Document, 'file_size_bytes' | 'status' | 'updated_at'>[]
  const staleBefore = now.getTime() - STALE_PROCESSING_MS
  return {
    count: rows.length,
    bytes: rows.reduce((sum, r) => sum + Number(r.file_size_bytes || 0), 0),
    processing: rows.filter(
      (r) =>
        (r.status === 'uploading' || r.status === 'processing') &&
        new Date(r.updated_at).getTime() > staleBefore
    ).length,
  }
}

/** 00025 마이그레이션이 아직 적용되지 않은 DB 인지(컬럼·함수 없음) 판별. */
export function isMissingScopeSchema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  return (
    error.code === '42703' || // undefined_column
    error.code === '42883' || // undefined_function
    error.code === 'PGRST202' || // function not found in schema cache
    error.code === 'PGRST204' || // column not found in schema cache
    /scope|expires_at|match_document_chunks_scoped/i.test(error.message ?? '')
  )
}
