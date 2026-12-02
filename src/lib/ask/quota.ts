/**
 * AI 질문 하루 한도 (서버 전용).
 *
 * 계정마다 하루 10회. 하루의 경계는 한국 시간 0시. 관리자는 제한하지 않는다.
 * 답변을 만들지 못한(오류) 질문은 횟수에서 뺀다. 사용량은 ask_usage 표에 따로 센다 —
 * 질문 기록을 지워도 횟수는 줄지 않는다.
 */
import { createAdminClient } from '@/lib/supabase/admin'

export const DAILY_ASK_LIMIT = 10

/** 한국 날짜 'YYYY-MM-DD'. */
export function kstDay(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export function remainingAsks(used: number, limit = DAILY_ASK_LIMIT): number {
  return Math.max(0, limit - Math.max(0, used))
}

/** 오늘 쓴 횟수. 표가 없거나 읽지 못하면 0 으로 본다(화면 표시용). */
export async function getAskUsed(userId: string, now: Date = new Date()): Promise<number> {
  const { data } = await createAdminClient()
    .from('ask_usage')
    .select('count')
    .eq('user_id', userId)
    .eq('day', kstDay(now))
    .maybeSingle()
  return (data as { count?: number } | null)?.count ?? 0
}

export type ConsumeResult =
  | { ok: true; used: number; remaining: number }
  | { ok: false; reason: 'limit' }
  /** 한도 기능을 쓸 수 없는 상태(표·함수 없음 등). 호출부가 어떻게 할지 정한다. */
  | { ok: false; reason: 'unavailable' }

/** 질문 한 번을 쓴다. 한도를 넘으면 { ok: false, reason: 'limit' }. */
export async function consumeAsk(userId: string, now: Date = new Date()): Promise<ConsumeResult> {
  const { data, error } = await createAdminClient().rpc('consume_ask_quota', {
    p_user: userId,
    p_day: kstDay(now),
    p_limit: DAILY_ASK_LIMIT,
  })
  if (error) return { ok: false, reason: 'unavailable' }
  if (data == null) return { ok: false, reason: 'limit' }
  const used = Number(data)
  return { ok: true, used, remaining: remainingAsks(used) }
}

/** 답변을 만들지 못했을 때 한 번을 돌려준다. 실패해도 던지지 않는다. */
export async function refundAsk(userId: string, now: Date = new Date()): Promise<void> {
  try {
    await createAdminClient().rpc('refund_ask_quota', { p_user: userId, p_day: kstDay(now) })
  } catch {
    /* 무시 */
  }
}
