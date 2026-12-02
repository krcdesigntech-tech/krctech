/**
 * AI 질문 기록 (서버 전용).
 *
 * 질문·답변·근거는 qa_logs 에 남고, 본인만 30일 동안 다시 볼 수 있다.
 * 30일이 지난 기록은 하루 한 번 정리 작업이 지운다(/api/documents/cleanup).
 * 조회도 30일 안의 것만 돌려주므로 정리가 늦어져도 오래된 기록은 보이지 않는다.
 *
 * 모든 함수는 호출부가 검증한 로그인 사용자 id 로만 범위를 좁힌다.
 */
import { createAdminClient } from '@/lib/supabase/admin'

export const HISTORY_DAYS = 30

export interface HistoryItem {
  id: string
  question: string
  status: 'success' | 'empty' | 'error'
  created_at: string
}

export interface HistoryDetail extends HistoryItem {
  answer: string | null
  sources: unknown[]
}

export function historyCutoff(now: Date = new Date()): string {
  return new Date(now.getTime() - HISTORY_DAYS * 24 * 60 * 60 * 1000).toISOString()
}

/** 남은 보관 일수(올림, 최소 0). */
export function historyDaysLeft(createdAt: string, now: Date = new Date()): number {
  const expires = new Date(createdAt).getTime() + HISTORY_DAYS * 24 * 60 * 60 * 1000
  return Math.max(0, Math.ceil((expires - now.getTime()) / (24 * 60 * 60 * 1000)))
}

export async function listHistory(userId: string, opts: { limit?: number; search?: string } = {}): Promise<HistoryItem[]> {
  let query = createAdminClient()
    .from('qa_logs')
    .select('id, question, status, created_at')
    .eq('user_id', userId)
    .in('status', ['success', 'empty']) // 오류로 끝난 질문은 다시 볼 답변이 없다
    .gt('created_at', historyCutoff())
    .order('created_at', { ascending: false })
    .limit(Math.min(opts.limit ?? 200, 500))
  const search = opts.search?.trim()
  if (search) query = query.ilike('question', `%${search.replace(/[\\%_]/g, '\\$&')}%`)
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return (data ?? []) as HistoryItem[]
}

/** 본인의 30일 안 기록 한 건. 남의 것이거나 지났으면 null. */
export async function getHistoryItem(userId: string, id: string): Promise<HistoryDetail | null> {
  const { data, error } = await createAdminClient()
    .from('qa_logs')
    .select('id, question, status, created_at, answer, sources')
    .eq('id', id)
    .eq('user_id', userId)
    .gt('created_at', historyCutoff())
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const row = data as HistoryDetail
  return { ...row, sources: Array.isArray(row.sources) ? row.sources : [] }
}

/** 본인 기록 삭제. id 를 주지 않으면 전부. 지운 건수를 돌려준다. */
export async function deleteHistory(userId: string, id?: string): Promise<number> {
  let query = createAdminClient().from('qa_logs').delete({ count: 'exact' }).eq('user_id', userId)
  if (id) query = query.eq('id', id)
  const { error, count } = await query
  if (error) throw new Error(error.message)
  return count ?? 0
}

/** 보관 기한이 지난 기록을 모두 지운다(정리 작업용). 피드백은 함께 지워진다(ON DELETE CASCADE). */
export async function purgeExpiredHistory(): Promise<number> {
  const { error, count } = await createAdminClient()
    .from('qa_logs')
    .delete({ count: 'exact' })
    .lt('created_at', historyCutoff())
  if (error) throw new Error(error.message)
  return count ?? 0
}
