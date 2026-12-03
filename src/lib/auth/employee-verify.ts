/**
 * 직원 본인확인 규칙 (순수 로직 — DB·네트워크 없음).
 *
 * 사번·직원 명부를 보유하지 않는 도메인 메일 인증 방식:
 *   1) 구글 로그인만 받는다.
 *   2) 처음 로그인한 계정은 '본인확인 전(pending)' 이다.
 *   3) 회사 메일(@ekr.or.kr) 앞 아이디만 입력하면 메모리에서만 주소를 조합해 6자리 코드를 보낸다.
 *      DB 에는 화면 표시용 아이디(company_id)와 중복 방지용 비가역 해시(company_email_hash)만 보관한다.
 *   4) 코드를 확인하면 '확인됨(verified)' 이 된다. 한 회사 메일은 한 계정에만 연결된다.
 */

import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'

// ── 회사 메일 아이디 (@ekr.or.kr) ─────────────────────────────────────────
export const COMPANY_DOMAIN = 'ekr.or.kr'
export const ALLOWED_DOMAINS = [COMPANY_DOMAIN]

// 영문 소문자·숫자·점(.)·밑줄(_)·하이픈(-)만 허용. '+' 별칭(서브어드레싱)을 막아 1메일 다계정 우회를 방지한다.
const COMPANY_ID_RE = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/

/**
 * 입력값에서 @ekr.or.kr 앞 아이디를 정리한다.
 * 사용자가 실수로 전체 주소(hong@ekr.or.kr)를 붙여 넣어도 @ekr.or.kr 만 떼어 내고,
 * 다른 도메인(@gmail.com 등)은 그대로 남겨 검증에서 거부한다.
 */
export function normalizeCompanyId(value: unknown): string {
  if (value == null) return ''
  const s = String(value).normalize('NFKC').trim().toLowerCase()
  const suffix = `@${COMPANY_DOMAIN}`
  if (s.endsWith(suffix)) return s.slice(0, -suffix.length)
  return s
}

export function isValidCompanyId(id: string): boolean {
  if (!id || id.includes('..')) return false
  return COMPANY_ID_RE.test(id)
}

export function buildCompanyEmail(id: string): string {
  return `${id}@${COMPANY_DOMAIN}`
}

export function normalizeEmail(value: unknown): string {
  return String(value ?? '').trim().toLowerCase()
}

export function isCompanyEmail(email: string): boolean {
  const e = normalizeEmail(email)
  const at = e.lastIndexOf('@')
  if (at <= 0 || e.indexOf('@') !== at) return false
  const local = e.slice(0, at)
  const domain = e.slice(at + 1)
  return isValidCompanyId(local) && ALLOWED_DOMAINS.includes(domain)
}

// ── 잠금 ──────────────────────────────────────────────────────────────────
const ACCOUNT_SOFT_THRESHOLD = 5
const ACCOUNT_HARD_THRESHOLD = 10
const SOFT_MINUTES = 30
const HARD_MINUTES = 60 * 24

export function accountLockMinutes(failed: number): number {
  if (failed >= ACCOUNT_HARD_THRESHOLD) return HARD_MINUTES
  if (failed >= ACCOUNT_SOFT_THRESHOLD) return SOFT_MINUTES
  return 0
}

/** IP·전체 축: 최근 WINDOW_MINUTES 분 동안의 실패 수 상한. */
export const WINDOW_MINUTES = 10
export const IP_MAX_FAILURES = 20
export const GLOBAL_MAX_FAILURES = 200

// ── 해시 · 코드 ───────────────────────────────────────────────────────────
const hmac = (pepper: string, message: string) =>
  createHmac('sha256', pepper).update(message).digest('hex')

/** 중복 가입 방지용 비가역 해시(원문 이메일은 DB 에 저장하지 않는다). */
export function emailHash(email: string, pepper: string): string {
  return hmac(pepper, `email:${normalizeEmail(email)}`)
}

export const CODE_TTL_MINUTES = 10
/** 코드 하나에 틀릴 수 있는 횟수 */
export const MAX_CODE_ATTEMPTS = 5
/** 한 계정 / 한 회사 메일이 한 시간에 받을 수 있는 코드 수 */
export const SEND_PER_HOUR_USER = 5
export const SEND_PER_HOUR_EMAIL = 5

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

/** 로그에 이메일·아이디를 남기지 않기 위한 짧은 표식. */
export function correlationTag(key: string, pepper: string): string {
  return hmac(pepper, `tag:${key}`).slice(0, 10)
}

// ── 로그인 제공자 ─────────────────────────────────────────────────────────
export { ALLOWED_LOGIN_PROVIDERS, isGoogleUser } from './google-user'

/** 화면 안내용 가린 주소 (예: ho●●@ekr.or.kr). */
export function maskedCompanyEmail(id?: string): string {
  if (!id) return `●●●●@${COMPANY_DOMAIN}`
  const visible = id.length <= 2 ? id.slice(0, 1) : id.slice(0, 2)
  return `${visible}●●@${COMPANY_DOMAIN}`
}

export function codeMailMessage(code: string): { subject: string; text: string; html: string } {
  const subject = `[기술박사의 농공노트] 본인확인 코드 ${code}`
  const text = [
    '기술박사의 농공노트 본인확인 코드입니다.',
    '',
    `코드: ${code}`,
    '',
    `${CODE_TTL_MINUTES}분 안에 본인확인 화면에 입력해 주세요.`,
    '본인이 요청하지 않았다면 이 메일을 무시해 주세요. 코드를 다른 사람에게 알려 주지 마세요.',
  ].join('\n')
  const html = `<div style="font-family:sans-serif;font-size:15px;line-height:1.7;color:#252523">
<p>기술박사의 농공노트 본인확인 코드입니다.</p>
<p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:16px 0">${code}</p>
<p>${CODE_TTL_MINUTES}분 안에 본인확인 화면에 입력해 주세요.</p>
<p style="color:#6c6a64">본인이 요청하지 않았다면 이 메일을 무시해 주세요. 코드를 다른 사람에게 알려 주지 마세요.</p>
</div>`
  return { subject, text, html }
}
