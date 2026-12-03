/**
 * 직원 본인확인 — DB·메일을 다루는 서버 로직.
 *
 * 직원 명부·사번은 보유하지 않고, 사용자가 입력한 @ekr.or.kr 앞 아이디로
 * 6자리 인증 코드를 발송해 회사 메일 소유만 확인한다.
 * DB 에는 화면 표시용 회사 아이디(company_id)와 1메일 1계정 보장용 비가역 해시(company_email_hash)만 저장한다.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  CODE_TTL_MINUTES,
  GLOBAL_MAX_FAILURES,
  IP_MAX_FAILURES,
  MAX_CODE_ATTEMPTS,
  SEND_PER_HOUR_EMAIL,
  SEND_PER_HOUR_USER,
  WINDOW_MINUTES,
  accountLockMinutes,
  buildCompanyEmail,
  codeHash,
  codeMailMessage,
  codeMatches,
  correlationTag,
  emailHash,
  isValidCompanyId,
  maskedCompanyEmail,
  newCode,
  normalizeCompanyId,
} from './employee-verify'
import { mailerConfigured, sendMail } from './mailer'

export interface VerifyResult {
  status: number
  body: { success: boolean; code: string; message: string; sentTo?: string; expiresInMinutes?: number }
}

interface ProfileRow {
  id: string
  access_status: 'pending' | 'verified'
  verify_failed_count: number
  verify_locked_until: string | null
}

const LOCKED_MESSAGE =
  '본인확인 시도가 너무 많습니다. 잠시 후 다시 시도하거나 관리자에게 문의해 주세요.'
const UNAVAILABLE_MESSAGE =
  '본인확인을 지금 처리할 수 없습니다. 잠시 후 다시 시도하거나 관리자에게 문의해 주세요.'
const WRONG_CODE_MESSAGE = '코드가 맞지 않거나 만료되었습니다. 다시 확인해 주세요.'
const ALREADY_CLAIMED_MESSAGE =
  '이미 다른 계정에 인증된 회사 메일입니다. 기존 Google 계정으로 로그인하거나 계정을 삭제한 뒤 다시 시도해 주세요.'

const fail = (status: number, code: string, message: string): VerifyResult => ({
  status,
  body: { success: false, code, message },
})

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const isFuture = (iso: string | null | undefined) => !!iso && new Date(iso).getTime() > Date.now()

function getPepper(): string {
  return process.env.ROSTER_PEPPER || process.env.VERIFY_PEPPER || ''
}

async function log(
  db: SupabaseClient,
  userId: string,
  action: string,
  success: boolean,
  ip: string | null,
  note: string
) {
  await db
    .from('employee_verify_logs')
    .insert({ user_id: userId, action, success, ip_address: ip, note })
    .then(
      () => undefined,
      () => undefined
    )
}

async function countRecentFailures(db: SupabaseClient, ip?: string | null): Promise<number> {
  let query = db
    .from('employee_verify_logs')
    .select('id', { count: 'exact', head: true })
    .eq('success', false)
    .gt('created_at', minutesAgo(WINDOW_MINUTES))
  if (ip) query = query.eq('ip_address', ip)
  const { count } = await query
  return count ?? 0
}

/** 실패를 계정에 기록하고 필요하면 잠근다. */
async function recordAccountFailure(db: SupabaseClient, profile: ProfileRow) {
  const failed = (profile.verify_failed_count ?? 0) + 1
  const lock = accountLockMinutes(failed)
  await db
    .from('profiles')
    .update({
      verify_failed_count: failed,
      verify_locked_until: lock ? minutesFromNow(lock) : profile.verify_locked_until,
    })
    .eq('id', profile.id)
}

/** 공통 사전 검사. 통과하면 null. */
async function precheck(
  db: SupabaseClient,
  profile: ProfileRow,
  ip: string | null,
  pepper: string
): Promise<VerifyResult | null> {
  if (profile.access_status !== 'pending') {
    return fail(403, 'VERIFY_NOT_NEEDED', '이미 본인확인을 마친 계정입니다.')
  }

  // 닫힌 쪽으로 실패: 페퍼·메일 발송 설정이 없으면 아무도 통과시키지 않는다.
  if (!pepper || !mailerConfigured()) {
    await log(db, profile.id, 'unavailable', false, ip, '페퍼 또는 메일 발송 미설정')
    return fail(503, 'VERIFY_UNAVAILABLE', UNAVAILABLE_MESSAGE)
  }

  // 1축: 계정
  if (isFuture(profile.verify_locked_until)) {
    await log(db, profile.id, 'locked', false, ip, 'account lock')
    return fail(429, 'VERIFY_LOCKED', LOCKED_MESSAGE)
  }
  // 2축: IP · 전체
  if (ip && (await countRecentFailures(db, ip)) >= IP_MAX_FAILURES) {
    await log(db, profile.id, 'locked', false, ip, 'ip throttle')
    return fail(429, 'VERIFY_LOCKED', LOCKED_MESSAGE)
  }
  if ((await countRecentFailures(db)) >= GLOBAL_MAX_FAILURES) {
    await log(db, profile.id, 'unavailable', false, ip, 'global throttle')
    return fail(503, 'VERIFY_UNAVAILABLE', UNAVAILABLE_MESSAGE)
  }
  return null
}

async function sentInLastHour(db: SupabaseClient, column: 'user_id' | 'email_hash', value: string) {
  const { count } = await db
    .from('employee_verify_codes')
    .select('id', { count: 'exact', head: true })
    .eq(column, value)
    .gt('created_at', minutesAgo(60))
  return count ?? 0
}

async function storeCode(
  db: SupabaseClient,
  userId: string,
  companyId: string,
  eHash: string,
  hash: string
) {
  // 이전 코드는 무효로 한다(가장 최근 코드 하나만 유효).
  await db
    .from('employee_verify_codes')
    .update({ consumed_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('consumed_at', null)
  const { error } = await db.from('employee_verify_codes').insert({
    user_id: userId,
    company_id: companyId,
    email_hash: eHash,
    code_hash: hash,
    expires_at: minutesFromNow(CODE_TTL_MINUTES),
  })
  if (error) throw new Error(error.message)
}

/** 1단계: @ekr.or.kr 앞 아이디를 받아 해당 회사 메일로 6자리 코드를 보낸다. */
export async function requestEmployeeCode(
  db: SupabaseClient,
  profile: ProfileRow,
  rawCompanyId: unknown,
  ip: string | null
): Promise<VerifyResult> {
  const pepper = getPepper()
  const blocked = await precheck(db, profile, ip, pepper)
  if (blocked) return blocked

  const companyId = normalizeCompanyId(rawCompanyId)
  if (!isValidCompanyId(companyId)) {
    await log(db, profile.id, 'invalid', false, ip, 'format')
    return fail(
      400,
      'VERIFY_INVALID_FORMAT',
      '회사 메일(@ekr.or.kr) 앞 아이디를 영문·숫자·점(.)·하이픈(-)으로 입력해 주세요.'
    )
  }

  const companyEmail = buildCompanyEmail(companyId)
  const eHash = emailHash(companyEmail, pepper)
  const tag = correlationTag(eHash, pepper)

  // 발송 한도 (계정별 / 대상 메일별)
  if ((await sentInLastHour(db, 'user_id', profile.id)) >= SEND_PER_HOUR_USER) {
    await log(db, profile.id, 'locked', false, ip, `send throttle user tag=${tag}`)
    return fail(429, 'VERIFY_LOCKED', LOCKED_MESSAGE)
  }
  if ((await sentInLastHour(db, 'email_hash', eHash)) >= SEND_PER_HOUR_EMAIL) {
    await log(db, profile.id, 'locked', false, ip, `send throttle email tag=${tag}`)
    return fail(429, 'VERIFY_LOCKED', LOCKED_MESSAGE)
  }

  // 이미 다른 계정에 연결된 회사 메일인지 확인(동료 메일함 스팸 방지)
  const { data: other } = await db
    .from('profiles')
    .select('id')
    .eq('company_email_hash', eHash)
    .neq('id', profile.id)
    .maybeSingle()
  if (other) {
    await recordAccountFailure(db, profile)
    await log(db, profile.id, 'request', false, ip, `already claimed tag=${tag}`)
    return fail(409, 'VERIFY_ALREADY_CLAIMED', ALREADY_CLAIMED_MESSAGE)
  }

  const code = newCode()
  try {
    await storeCode(db, profile.id, companyId, eHash, codeHash(profile.id, code, pepper))
    const mail = codeMailMessage(code)
    await sendMail(companyEmail, mail.subject, mail.text, mail.html)
  } catch {
    await log(db, profile.id, 'unavailable', false, ip, `send failed tag=${tag}`)
    return fail(503, 'VERIFY_UNAVAILABLE', UNAVAILABLE_MESSAGE)
  }

  await log(db, profile.id, 'request', true, ip, `code sent tag=${tag}`)
  const masked = maskedCompanyEmail(companyId)
  return {
    status: 200,
    body: {
      success: true,
      code: 'CODE_SENT',
      message: `회사 메일(${masked})로 6자리 코드를 보냈습니다. 메일함을 확인해 주세요.`,
      sentTo: masked,
      expiresInMinutes: CODE_TTL_MINUTES,
    },
  }
}

/** 2단계: 코드를 확인하고 계정을 직원 인증 완료 상태로 바꾼다. */
export async function confirmEmployeeCode(
  db: SupabaseClient,
  profile: ProfileRow,
  rawCode: unknown,
  ip: string | null
): Promise<VerifyResult> {
  const pepper = getPepper()
  const blocked = await precheck(db, profile, ip, pepper)
  if (blocked) return blocked

  const code = String(rawCode ?? '').normalize('NFKC').replace(/\s/g, '')
  if (!/^\d{6}$/.test(code)) {
    await log(db, profile.id, 'invalid', false, ip, 'code format')
    return fail(400, 'VERIFY_INVALID_FORMAT', '메일로 받은 6자리 숫자 코드를 입력해 주세요.')
  }

  const { data: pendingCode } = await db
    .from('employee_verify_codes')
    .select('id, company_id, email_hash, code_hash, attempts, expires_at')
    .eq('user_id', profile.id)
    .is('consumed_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!pendingCode || !isFuture(pendingCode.expires_at as string)) {
    await recordAccountFailure(db, profile)
    await log(db, profile.id, 'confirm', false, ip, 'no active code')
    return fail(400, 'VERIFY_WRONG_CODE', WRONG_CODE_MESSAGE)
  }

  const eHash = pendingCode.email_hash as string
  const tag = correlationTag(eHash, pepper)
  const attempts = (pendingCode.attempts as number) + 1

  const matched = !!eHash && codeMatches(profile.id, code, pendingCode.code_hash as string, pepper)

  if (!matched) {
    await db
      .from('employee_verify_codes')
      .update({
        attempts,
        consumed_at: attempts >= MAX_CODE_ATTEMPTS ? new Date().toISOString() : null,
      })
      .eq('id', pendingCode.id)
    await recordAccountFailure(db, profile)
    await log(db, profile.id, 'confirm', false, ip, `wrong code tag=${tag}`)
    return fail(400, 'VERIFY_WRONG_CODE', WRONG_CODE_MESSAGE)
  }

  const now = new Date().toISOString()
  const verifiedCompanyId =
    typeof pendingCode.company_id === 'string' && pendingCode.company_id.trim()
      ? pendingCode.company_id.trim()
      : null
  const update = await db
    .from('profiles')
    .update({
      access_status: 'verified',
      company_id: verifiedCompanyId,
      company_email_hash: eHash,
      verified_at: now,
      verify_failed_count: 0,
      verify_locked_until: null,
    })
    .eq('id', profile.id)

  if (update.error) {
    // 동시에 다른 계정이 같은 메일 해시를 선점한 경우(유니크 제약 23505)
    if ((update.error as { code?: string }).code === '23505') {
      await log(db, profile.id, 'confirm', false, ip, `duplicate email hash tag=${tag}`)
      return fail(409, 'VERIFY_ALREADY_CLAIMED', ALREADY_CLAIMED_MESSAGE)
    }
    await log(db, profile.id, 'confirm', false, ip, `profile update failed tag=${tag}`)
    return fail(503, 'VERIFY_UNAVAILABLE', UNAVAILABLE_MESSAGE)
  }

  await db.from('employee_verify_codes').update({ consumed_at: now, attempts }).eq('id', pendingCode.id)
  await log(db, profile.id, 'confirm', true, ip, `verified tag=${tag}`)
  return {
    status: 200,
    body: { success: true, code: 'VERIFIED', message: '본인확인이 끝났습니다.' },
  }
}

/** 요청에서 로그인 사용자의 본인확인용 프로필을 읽는다(관리 클라이언트). */
export async function loadVerifyProfile(db: SupabaseClient, userId: string): Promise<ProfileRow | null> {
  const { data } = await db
    .from('profiles')
    .select('id, access_status, verify_failed_count, verify_locked_until')
    .eq('id', userId)
    .maybeSingle()
  return (data as ProfileRow | null) ?? null
}
