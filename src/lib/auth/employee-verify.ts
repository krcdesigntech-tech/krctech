/**
 * 직원 본인확인 규칙 (순수 로직 — DB·네트워크 없음).
 *
 * 로그인 방식은 KRC 해외사업관리시스템(krcglobal)과 같다.
 *   1) 구글 로그인만 받는다.
 *   2) 처음 로그인한 계정은 '본인확인 전(pending)' 이다.
 *   3) 사번 7자리를 넣으면 직원 명부에 등록된 그 사번의 회사 메일(@ekr.or.kr)로 6자리 코드를 보낸다.
 *      주소는 이용자가 적지 않는다 — 남의 사번으로는 코드를 받을 수 없다.
 *   4) 코드를 확인하면 '확인됨(verified)' 이 된다. 한 사번은 한 계정에만 연결된다.
 *
 * 명부의 회사 메일은 서버 환경 변수 ROSTER_PEPPER 에서 만든 열쇠로 암호화해 둔다.
 * 열쇠가 DB 밖에 있으므로 DB 만 유출돼서는 주소를 알 수 없다.
 */

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

// ── 사번 ──────────────────────────────────────────────────────────────────
const EMPLOYEE_NUMBER_RE = /^\d{7}$/

export function normalizeEmployeeNumber(value: unknown): string {
  if (value == null) return ''
  return String(value)
    .normalize('NFKC') // 전각 숫자 → 반각
    .replace(/[\s-]/g, '')
}

export function isValidEmployeeNumber(value: string): boolean {
  return EMPLOYEE_NUMBER_RE.test(value)
}

// ── 잠금 ──────────────────────────────────────────────────────────────────
// 계정 축: 한 구글 계정이 여러 사번을 찔러 보는 것을 막는다.
const ACCOUNT_SOFT_THRESHOLD = 5
const ACCOUNT_HARD_THRESHOLD = 10
// 사번 축: 여러 계정으로 한 사번의 코드를 맞히려는 것을 막는다.
const ROSTER_SOFT_THRESHOLD = 5
const ROSTER_HARD_THRESHOLD = 20
const SOFT_MINUTES = 30
const HARD_MINUTES = 60 * 24

function lockMinutes(failed: number, soft: number, hard: number): number {
  if (failed >= hard) return HARD_MINUTES
  if (failed >= soft) return SOFT_MINUTES
  return 0
}

export const accountLockMinutes = (failed: number) =>
  lockMinutes(failed, ACCOUNT_SOFT_THRESHOLD, ACCOUNT_HARD_THRESHOLD)
export const rosterLockMinutes = (failed: number) =>
  lockMinutes(failed, ROSTER_SOFT_THRESHOLD, ROSTER_HARD_THRESHOLD)

/** IP·전체 축: 최근 WINDOW_MINUTES 분 동안의 실패 수 상한. */
export const WINDOW_MINUTES = 10
export const IP_MAX_FAILURES = 20
export const GLOBAL_MAX_FAILURES = 200

// ── 회사 메일 ─────────────────────────────────────────────────────────────
export const ALLOWED_DOMAINS = ['ekr.or.kr']
const LOCAL_RE = /^[A-Za-z0-9._%+-]{1,64}$/

export function normalizeEmail(value: unknown): string {
  return String(value ?? '').trim().toLowerCase()
}

export function isCompanyEmail(email: string): boolean {
  const e = normalizeEmail(email)
  const at = e.lastIndexOf('@')
  if (at <= 0 || e.indexOf('@') !== at) return false
  return LOCAL_RE.test(e.slice(0, at)) && ALLOWED_DOMAINS.includes(e.slice(at + 1))
}

function keyFromPepper(pepper: string): Buffer {
  return createHash('sha256').update(`roster-email-key:${pepper}`).digest()
}

/** AES-256-GCM. 결과는 base64url(iv 12 + tag 16 + 암호문). */
export function encryptEmail(email: string, pepper: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyFromPepper(pepper), iv)
  const body = Buffer.concat([cipher.update(normalizeEmail(email), 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')
}

/** 풀 수 없으면(다른 페퍼·변조·빈 값) 빈 문자열. */
export function decryptEmail(token: string | null | undefined, pepper: string): string {
  if (!token) return ''
  try {
    const raw = Buffer.from(token, 'base64url')
    if (raw.length < 12 + 16 + 1) return ''
    const decipher = createDecipheriv('aes-256-gcm', keyFromPepper(pepper), raw.subarray(0, 12))
    decipher.setAuthTag(raw.subarray(12, 28))
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
  } catch {
    return ''
  }
}

const hmac = (pepper: string, message: string) =>
  createHmac('sha256', pepper).update(message).digest('hex')

/** 어느 회사 메일로 확인했는지 남기되 주소 자체는 저장하지 않기 위한 값. */
export function emailHash(email: string, pepper: string): string {
  return hmac(pepper, `email:${normalizeEmail(email)}`)
}

// ── 코드 ──────────────────────────────────────────────────────────────────
export const CODE_TTL_MINUTES = 10
/** 코드 하나에 틀릴 수 있는 횟수 */
export const MAX_CODE_ATTEMPTS = 5
/** 한 계정 / 한 사번이 한 시간에 받을 수 있는 코드 수 */
export const SEND_PER_HOUR_USER = 5
export const SEND_PER_HOUR_EMPLOYEE = 5

export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}

/** 코드는 계정 id 와 함께 해시한다 — 다른 계정이 받은 코드로는 통과할 수 없다. */
export function codeHash(userId: string, code: string, pepper: string): string {
  return hmac(pepper, `code:${userId}:${code.trim()}`)
}

export function codeMatches(userId: string, code: string, stored: string, pepper: string): boolean {
  if (!code?.trim() || !stored) return false
  const a = Buffer.from(codeHash(userId, code, pepper), 'hex')
  const b = Buffer.from(stored, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}

/** 로그에 사번을 그대로 남기지 않기 위한 짧은 표식. */
export function correlationTag(employeeNumber: string, pepper: string): string {
  return hmac(pepper, `tag:${employeeNumber}`).slice(0, 10)
}

// ── 로그인 제공자 ─────────────────────────────────────────────────────────
// (Edge 런타임인 미들웨어도 쓰므로 node:crypto 가 없는 별도 파일에 둔다)
export { ALLOWED_LOGIN_PROVIDERS, isGoogleUser } from './google-user'

/** 화면에 보여 주는 가린 주소 — 도메인만 보인다. */
export function maskedCompanyEmail(): string {
  return `●●●●@${ALLOWED_DOMAINS[0]}`
}

export function codeMailMessage(code: string): { subject: string; text: string; html: string } {
  const subject = `[KRC 조사설계 가이드] 본인확인 코드 ${code}`
  const text = [
    'KRC 조사설계 법령 및 인허가 검토 가이드 본인확인 코드입니다.',
    '',
    `코드: ${code}`,
    '',
    `${CODE_TTL_MINUTES}분 안에 본인확인 화면에 입력해 주세요.`,
    '본인이 요청하지 않았다면 이 메일을 무시해 주세요. 코드를 다른 사람에게 알려 주지 마세요.',
  ].join('\n')
  const html = `<div style="font-family:sans-serif;font-size:15px;line-height:1.7;color:#252523">
<p>KRC 조사설계 법령 및 인허가 검토 가이드 본인확인 코드입니다.</p>
<p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:16px 0">${code}</p>
<p>${CODE_TTL_MINUTES}분 안에 본인확인 화면에 입력해 주세요.</p>
<p style="color:#6c6a64">본인이 요청하지 않았다면 이 메일을 무시해 주세요. 코드를 다른 사람에게 알려 주지 마세요.</p>
</div>`
  return { subject, text, html }
}
