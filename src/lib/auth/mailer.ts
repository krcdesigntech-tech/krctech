/**
 * 메일 발송 — Gmail SMTP(앱 비밀번호). 서버 전용.
 *
 * 발송 계정은 MAIL_USER(기본값은 KRC 해외사업관리시스템과 같은 계정), 앱 비밀번호는
 * 환경 변수 GMAIL_APP_PASSWORD 에만 둔다(저장소·로그에 남기지 않는다).
 */
import nodemailer from 'nodemailer'

const DEFAULT_USER = 'krc.globaloffice2@gmail.com'
const SENDER_NAME = 'KRC 조사설계 가이드'

const user = () => (process.env.MAIL_USER || DEFAULT_USER).trim()
const password = () => (process.env.GMAIL_APP_PASSWORD || '').replace(/\s/g, '')

export function mailerConfigured(): boolean {
  return !!user() && !!password()
}

/** 실패하면 던진다. 호출부는 주소·코드를 로그에 남기지 않는다. */
export async function sendMail(to: string, subject: string, text: string, html?: string): Promise<void> {
  if (!mailerConfigured()) throw new Error('메일 발송이 설정되지 않았습니다.')
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: user(), pass: password() },
    connectionTimeout: 7000,
    greetingTimeout: 7000,
    socketTimeout: 10000,
  })
  await transport.sendMail({
    from: { name: SENDER_NAME, address: user() },
    to,
    subject,
    text,
    html,
  })
}
