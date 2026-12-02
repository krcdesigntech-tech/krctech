/**
 * 직원 본인확인 — DB·메일을 다루는 서버 로직.
 *
 * 규칙(형식·잠금·코드·암호화)은 `./employee-verify`, 흐름은 KRC 해외사업관리시스템의
 * `/api/auth/verify-employee` 와 같다. 닫힌 쪽으로 실패한다: 페퍼·명부·메일 발송 중 하나라도
 * 준비되지 않으면 아무도 통과시키지 않는다.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  CODE_TTL_MINUTES,
  GLOBAL_MAX_FAILURES,
  IP_MAX_FAILURES,
  MAX_CODE_ATTEMPTS,
  SEND_PER_HOUR_EMPLOYEE,
  SEND_PER_HOUR_USER,
  WINDOW_MINUTES,
  accountLockMinutes,
  codeHash,
  codeMailMessage,
  codeMatches,
  correlationTag,
  decryptEmail,
  emailHash,
  isCompanyEmail,
  isValidEmployeeNumber,
  maskedCompanyEmail,
  newCode,
  normalizeEmployeeNumber,
  rosterLockMinutes,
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

interface RosterRow {
  id: string
  employee_number: string
  email_enc: string | null
  is_active: boolean
  claimed_user_id: string | null
  failed_attempt_count: number
  locked_until: string | null
}

const LOCKED_MESSAGE =
  '본인확인 시도가 너무 많습니다. 잠시 후 다시 시도하거나 관리자에게 문의해 주세요.'
const UNAVAILABLE_MESSAGE =
  '본인확인을 지금 처리할 수 없습니다. 잠시 후 다시 시도하거나 관리자에게 문의해 주세요.'
/** 코드가 틀렸을 때와 코드 기록이 없을 때 같은 문구를 쓴다(명부에 있는 사번인지 드러나지 않게). */
const WRONG_CODE_MESSAGE = '코드가 맞지 않거나 만료되었습니다. 다시 확인해 주세요.'

const fail = (status: number, code: string, message: string): VerifyResult => ({
  status,
  body: { success: false, code, message },
})

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const isFuture = (iso: string | null | undefined) => !!iso && new Date(iso).getTime() > Date.now()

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

async function recordRosterFailure(db: SupabaseClient, roster: RosterRow) {
  const failed = (roster.failed_attempt_count ?? 0) + 1
  const lock = rosterLockMinutes(failed)
  await db
    .from('employee_roster')
    .update({
      failed_attempt_count: failed,
      locked_until: lock ? minutesFromNow(lock) : roster.locked_until,
    })
    .eq('id', roster.id)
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

  // 닫힌 쪽으로 실패: 페퍼·명부·메일 중 하나라도 없으면 통과시키지 않는다.
  if (!pepper || !mailerConfigured()) {
    await log(db, profile.id, 'unavailable', false, ip, '페퍼 또는 메일 발송 미설정')
    return fail(503, 'ROSTER_UNAVAILABLE', UNAVAILABLE_MESSAGE)
  }
  const { count: rosterCount, error: rosterError } = await db
    .from('employee_roster')
    .select('id', { count: 'exact', head: true })
    .eq('is_active', true)
  if (rosterError || !rosterCount) {
    await log(db, profile.id, 'unavailable', false, ip, '명부 없음')
    return fail(503, 'ROSTER_UNAVAILABLE', UNAVAILABLE_MESSAGE)
  }

  // 1축: 계정
  if (isFuture(profile.verify_locked_until)) {
    await log(db, profile.id, 'locked', false, ip, 'account lock')
    return fail(429, 'VERIFY_LOCKED', LOCKED_MESSAGE)
  }
  // 3축: IP · 전체
  if (ip && (await countRecentFailures(db, ip)) >= IP_MAX_FAILURES) {
    await log(db, profile.id, 'locked', false, ip, 'ip throttle')
    return fail(429, 'VERIFY_LOCKED', LOCKED_MESSAGE)
  }
  if ((await countRecentFailures(db)) >= GLOBAL_MAX_FAILURES) {
    await log(db, profile.id, 'unavailable', false, ip, 'global throttle')
    return fail(503, 'ROSTER_UNAVAILABLE', UNAVAILABLE_MESSAGE)
  }
  return null
}

function codeSentResponse(): VerifyResult {
  return {
    status: 200,
    body: {
      success: true,
      code: 'CODE_SENT',
      message: `사번에 등록된 회사 메일(${maskedCompanyEmail()})로 코드를 보냈습니다. 메일함을 확인해 주세요.`,
      sentTo: maskedCompanyEmail(),
      expiresInMinutes: CODE_TTL_MINUTES,
    },
  }
}

async function sentInLastHour(db: SupabaseClient, column: 'user_id' | 'employee_number', value: string) {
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
  employeeNumber: string,
  rosterId: string | null,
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
    employee_number: employeeNumber,
    roster_id: rosterId,
    code_hash: hash,
    expires_at: minutesFromNow(CODE_TTL_MINUTES),
  })
  if (error) throw new Error(error.message)
}

/** 1단계: 사번을 받아 명부의 회사 메일로 코드를 보낸다. */
export async function requestEmployeeCode(
  db: SupabaseClient,
  profile: ProfileRow,
  rawEmployeeNumber: unknown,
  ip: string | null
): Promise<VerifyResult> {
  const pepper = process.env.ROSTER_PEPPER || ''
  const blocked = await precheck(db, profile, ip, pepper)
  if (blocked) return blocked

  const employeeNumber = normalizeEmployeeNumber(rawEmployeeNumber)
  if (!isValidEmployeeNumber(employeeNumber)) {
    await log(db, profile.id, 'invalid', false, ip, 'format')
    return fail(400, 'VERIFY_INVALID_FORMAT', '사번 7자리를 숫자로 입력해 주세요.')
  }
  const tag = correlationTag(employeeNumber, pepper)

  // 한 계정이 한 시간에 받을 수 있는 코드 수.
  if ((await sentInLastHour(db, 'user_id', profile.id)) >= SEND_PER_HOUR_USER) {
    await log(db, profile.id, 'locked', false, ip, `send throttle user tag=${tag}`)
    return fail(429, 'VERIFY_LOCKED', LOCKED_MESSAGE)
  }

  const { data: rosterData } = await db
    .from('employee_roster')
    .select('id, employee_number, email_enc, is_active, claimed_user_id, failed_attempt_count, locked_until')
    .eq('employee_number', employeeNumber)
    .maybeSingle()
  const roster = rosterData as RosterRow | null

  // 2축: 사번
  if (roster && isFuture(roster.locked_until)) {
    await log(db, profile.id, 'locked', false, ip, `roster lock tag=${tag}`)
    return fail(429, 'VERIFY_LOCKED', LOCKED_MESSAGE)
  }

  // 아래 경우들은 모두 "코드를 보냈다"와 같은 모양으로 답한다. 응답이 다르면 구글 계정만
  // 있어도 어떤 사번이 명부에 있는지·이미 쓰였는지·메일이 등록됐는지 알아볼 수 있다.
  // 맞을 수 없는 코드 기록을 남겨 다음 단계(코드 확인)와 발송 한도도 진짜와 똑같이 움직인다.
  const pretend = async (reason: string) => {
    await storeCode(db, profile.id, employeeNumber, null, codeHash(profile.id, `x:${newCode()}:${Date.now()}`, pepper))
    await recordAccountFailure(db, profile)
    if (roster) await recordRosterFailure(db, roster)
    await log(db, profile.id, 'request', false, ip, `${reason} tag=${tag}`)
    return codeSentResponse()
  }

  if (!roster) return pretend('not in roster')
  if (!roster.is_active) return pretend('inactive')

  const { data: other } = await db
    .from('profiles')
    .select('id')
    .eq('employee_number', employeeNumber)
    .neq('id', profile.id)
    .maybeSingle()
  if ((roster.claimed_user_id && roster.claimed_user_id !== profile.id) || other) {
    return pretend('already claimed')
  }

  const companyEmail = decryptEmail(roster.email_enc, pepper)
  if (!companyEmail || !isCompanyEmail(companyEmail)) return pretend('no roster email')

  if ((await sentInLastHour(db, 'employee_number', employeeNumber)) >= SEND_PER_HOUR_EMPLOYEE) {
    await log(db, profile.id, 'locked', false, ip, `send throttle employee tag=${tag}`)
    return fail(429, 'VERIFY_LOCKED', LOCKED_MESSAGE)
  }

  const code = newCode()
  try {
    await storeCode(db, profile.id, employeeNumber, roster.id, codeHash(profile.id, code, pepper))
    const mail = codeMailMessage(code)
    await sendMail(companyEmail, mail.subject, mail.text, mail.html)
  } catch {
    // 주소·코드는 로그에 남기지 않는다.
    await log(db, profile.id, 'unavailable', false, ip, `send failed tag=${tag}`)
    return fail(503, 'ROSTER_UNAVAILABLE', UNAVAILABLE_MESSAGE)
  }
  await log(db, profile.id, 'request', true, ip, `code sent tag=${tag}`)
  return codeSentResponse()
}

/** 2단계: 코드를 확인하고 계정에 사번을 연결한다. */
export async function confirmEmployeeCode(
  db: SupabaseClient,
  profile: ProfileRow,
  rawCode: unknown,
  ip: string | null
): Promise<VerifyResult> {
  const pepper = process.env.ROSTER_PEPPER || ''
  const blocked = await precheck(db, profile, ip, pepper)
  if (blocked) return blocked

  const code = String(rawCode ?? '').normalize('NFKC').replace(/\s/g, '')
  if (!/^\d{6}$/.test(code)) {
    await log(db, profile.id, 'invalid', false, ip, 'code format')
    return fail(400, 'VERIFY_INVALID_FORMAT', '메일로 받은 6자리 숫자 코드를 입력해 주세요.')
  }

  const { data: pendingCode } = await db
    .from('employee_verify_codes')
    .select('id, employee_number, roster_id, code_hash, attempts, expires_at')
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

  const employeeNumber = pendingCode.employee_number as string
  const tag = correlationTag(employeeNumber, pepper)
  const attempts = (pendingCode.attempts as number) + 1

  const { data: rosterData } = pendingCode.roster_id
    ? await db
        .from('employee_roster')
        .select('id, employee_number, email_enc, is_active, claimed_user_id, failed_attempt_count, locked_until')
        .eq('id', pendingCode.roster_id)
        .maybeSingle()
    : { data: null }
  const roster = rosterData as RosterRow | null

  const matched =
    !!roster &&
    roster.is_active &&
    !isFuture(roster.locked_until) &&
    (!roster.claimed_user_id || roster.claimed_user_id === profile.id) &&
    codeMatches(profile.id, code, pendingCode.code_hash as string, pepper)

  if (!matched) {
    // 틀린 횟수를 올리고, 한도에 닿으면 이 코드는 더 쓸 수 없다.
    await db
      .from('employee_verify_codes')
      .update({
        attempts,
        consumed_at: attempts >= MAX_CODE_ATTEMPTS ? new Date().toISOString() : null,
      })
      .eq('id', pendingCode.id)
    await recordAccountFailure(db, profile)
    if (roster) await recordRosterFailure(db, roster)
    await log(db, profile.id, 'confirm', false, ip, `wrong code tag=${tag}`)
    return fail(400, 'VERIFY_WRONG_CODE', WRONG_CODE_MESSAGE)
  }

  // 사번을 계정에 연결한다. 명부 쪽을 먼저 잡아(다른 계정이 동시에 잡는 경우 방지) 실패하면 중단.
  const now = new Date().toISOString()
  const claim = await db
    .from('employee_roster')
    .update({ claimed_user_id: profile.id, claimed_at: now, failed_attempt_count: 0, locked_until: null })
    .eq('id', roster!.id)
    .or(`claimed_user_id.is.null,claimed_user_id.eq.${profile.id}`)
    .select('id')
  if (claim.error || !claim.data?.length) {
    await log(db, profile.id, 'confirm', false, ip, `claim failed tag=${tag}`)
    return fail(409, 'VERIFY_WRONG_CODE', WRONG_CODE_MESSAGE)
  }

  const companyEmail = decryptEmail(roster!.email_enc, pepper)
  const update = await db
    .from('profiles')
    .update({
      access_status: 'verified',
      employee_number: employeeNumber,
      company_email_hash: companyEmail ? emailHash(companyEmail, pepper) : null,
      verified_at: now,
      verify_failed_count: 0,
      verify_locked_until: null,
    })
    .eq('id', profile.id)
  if (update.error) {
    // 계정 갱신이 실패하면 명부 연결을 되돌린다(사번이 묶인 채 계정은 미확인으로 남지 않게).
    await db.from('employee_roster').update({ claimed_user_id: null, claimed_at: null }).eq('id', roster!.id)
    await log(db, profile.id, 'confirm', false, ip, `profile update failed tag=${tag}`)
    return fail(503, 'ROSTER_UNAVAILABLE', UNAVAILABLE_MESSAGE)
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
