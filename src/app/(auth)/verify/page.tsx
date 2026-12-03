'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Mail, MailCheck, LogOut } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { createClient } from '@/lib/supabase/client'
import { markUnlocked } from '@/lib/native/app-lock'
import { DeleteAccountButton } from '@/components/layout/DeleteAccountButton'

type Step = 'email' | 'code'

interface ApiBody {
  success?: boolean
  code?: string
  message?: string
  sentTo?: string
  expiresInMinutes?: number
}

const COMPANY_DOMAIN = 'ekr.or.kr'
const COMPANY_ID_RE = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/

function cleanEmailId(raw: string): string {
  const s = raw.trim().toLowerCase()
  const suffix = `@${COMPANY_DOMAIN}`
  return s.endsWith(suffix) ? s.slice(0, -suffix.length) : s
}

/**
 * 직원 본인확인 — 구글 로그인 뒤 한 번만 거친다.
 * 1) 회사 메일(@ekr.or.kr) 앞 아이디 입력 → 6자리 인증 코드 발송
 * 2) 코드 입력 → 확인되면 서비스를 쓸 수 있다 (사번·직원명부 미보유, 아이디만 표시용 저장)
 */
export default function VerifyPage() {
  const router = useRouter()
  const [step, setStep] = useState<Step>('email')
  const [emailId, setEmailId] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const codeRef = useRef<HTMLInputElement | null>(null)

  async function post(path: string, body: Record<string, string>): Promise<{ ok: boolean; body: ApiBody }> {
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = (await res.json().catch(() => ({}))) as ApiBody
      return { ok: res.ok && !!json.success, body: json }
    } catch {
      return { ok: false, body: { message: '네트워크 오류입니다. 연결을 확인하고 다시 시도해 주세요.' } }
    }
  }

  const normalizedId = cleanEmailId(emailId)
  const emailIdValid = !!normalizedId && !normalizedId.includes('..') && COMPANY_ID_RE.test(normalizedId)
  const codeValid = /^\d{6}$/.test(code)

  async function requestCode() {
    if (busy || !emailIdValid) return
    setBusy(true)
    setError(null)
    setNotice(null)
    const { ok, body } = await post('/api/auth/verify-employee', { emailId: normalizedId })
    setBusy(false)
    if (!ok) {
      setError(body.message || '코드를 보내지 못했습니다. 잠시 후 다시 시도해 주세요.')
      return
    }
    setNotice(body.message || '회사 메일로 코드를 보냈습니다.')
    setCode('')
    setStep('code')
    requestAnimationFrame(() => codeRef.current?.focus())
  }

  async function confirmCode() {
    if (busy || !codeValid) return
    setBusy(true)
    setError(null)
    const { ok, body } = await post('/api/auth/verify-employee/confirm', { code })
    if (!ok) {
      setBusy(false)
      setError(body.message || '확인하지 못했습니다. 다시 시도해 주세요.')
      return
    }
    markUnlocked()
    window.location.assign('/dashboard')
  }

  async function signOut() {
    await createClient().auth.signOut()
    router.push('/login')
  }

  return (
    <Card>
      <div className="text-center mb-6">
        <div className="mx-auto mb-3 w-12 h-12 rounded-xl bg-primary-light flex items-center justify-center">
          {step === 'email' ? (
            <Mail size={24} className="text-primary-700" aria-hidden="true" />
          ) : (
            <MailCheck size={24} className="text-primary-700" aria-hidden="true" />
          )}
        </div>
        <h2 className="text-xl font-bold text-gray-900">직원 메일 인증</h2>
        <p className="text-sm text-gray-600 mt-1.5 leading-relaxed">
          한국농어촌공사 직원(@{COMPANY_DOMAIN})만 이용할 수 있습니다.
          <br />
          처음 한 번만 메일 인증을 마치면 됩니다.
        </p>
      </div>

      <ol className="flex items-center justify-center gap-2 text-xs font-medium mb-6" aria-label="진행 단계">
        <li className={step === 'email' ? 'text-primary-700 font-semibold' : 'text-gray-500'}>
          1. 메일 아이디 입력
        </li>
        <li aria-hidden="true" className="text-gray-400">
          →
        </li>
        <li className={step === 'code' ? 'text-primary-700 font-semibold' : 'text-gray-500'}>
          2. 인증 코드 확인
        </li>
      </ol>

      {notice && step === 'code' && (
        <p className="text-sm text-status-info-ink bg-status-info-light px-3 py-2.5 rounded-btn mb-4 leading-relaxed">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-status-error-ink bg-status-error-light px-3 py-2.5 rounded-btn mb-4">
          {error}
        </p>
      )}

      {step === 'email' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (emailIdValid) requestCode()
          }}
        >
          <label htmlFor="company-email-id" className="block text-sm font-semibold text-gray-900 mb-1.5">
            회사 메일 아이디
          </label>
          <div className="flex items-stretch rounded-btn border border-gray-300 bg-white overflow-hidden focus-within:border-primary-600 focus-within:ring-2 focus-within:ring-primary/25">
            <input
              id="company-email-id"
              value={emailId}
              onChange={(e) => setEmailId(cleanEmailId(e.target.value).replace(/\s/g, '').slice(0, 64))}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              placeholder="아이디 입력"
              className="flex-1 min-w-0 h-12 px-3.5 bg-transparent text-base text-gray-900 placeholder:text-gray-400 focus:outline-none"
            />
            <span className="shrink-0 flex items-center px-3 bg-surface-soft border-l border-gray-200 text-sm font-medium text-gray-600 select-none">
              @{COMPANY_DOMAIN}
            </span>
          </div>
          <p className="text-[13px] text-gray-600 mt-2 leading-relaxed">
            입력한 <strong>@{COMPANY_DOMAIN}</strong> 주소로 6자리 인증 코드를 보냅니다.
            <br />
            사번이나 직원 명부는 저장하지 않으며, 인증된 회사 아이디만 화면 표시용으로 보관합니다.
          </p>
          <Button type="submit" size="lg" className="w-full mt-5" loading={busy} disabled={!emailIdValid}>
            인증 코드 받기
          </Button>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (codeValid) confirmCode()
          }}
        >
          <label htmlFor="verify-code" className="block text-sm font-semibold text-gray-900 mb-1.5">
            메일로 받은 코드 (6자리)
          </label>
          <input
            id="verify-code"
            ref={codeRef}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            className="w-full h-12 px-4 rounded-btn border border-gray-300 bg-white text-lg tracking-[0.4em] text-center text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary/25"
          />
          <p className="text-[13px] text-gray-600 mt-2 leading-relaxed">
            코드는 10분 동안 유효합니다. 메일이 오지 않으면 스팸함을 확인하고, 아이디가 틀렸다면 다시 입력해
            주세요.
          </p>
          <Button type="submit" size="lg" className="w-full mt-5" loading={busy} disabled={!codeValid}>
            확인
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full mt-2"
            disabled={busy}
            onClick={() => {
              setStep('email')
              setError(null)
              setNotice(null)
            }}
          >
            메일 아이디 다시 입력
          </Button>
        </form>
      )}

      <div className="mt-6 pt-4 border-t border-gray-200 text-center">
        <button
          type="button"
          onClick={signOut}
          className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900"
        >
          <LogOut size={15} aria-hidden="true" />
          다른 계정으로 로그인
        </button>
        <div className="mt-3">
          <DeleteAccountButton />
        </div>
      </div>
    </Card>
  )
}
