'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { IdCard, MailCheck, LogOut } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { createClient } from '@/lib/supabase/client'
import { markUnlocked } from '@/lib/native/app-lock'
import { DeleteAccountButton } from '@/components/layout/DeleteAccountButton'

type Step = 'employee' | 'code'

interface ApiBody {
  success?: boolean
  code?: string
  message?: string
  sentTo?: string
  expiresInMinutes?: number
}

/**
 * 본인확인 — 구글 로그인 뒤 한 번만 거친다.
 * 1) 사번 7자리 → 명부에 등록된 회사 메일로 6자리 코드 발송
 * 2) 코드 입력 → 확인되면 서비스를 쓸 수 있다
 */
export default function VerifyPage() {
  const router = useRouter()
  const [step, setStep] = useState<Step>('employee')
  const [employeeNumber, setEmployeeNumber] = useState('')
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

  async function requestCode() {
    if (busy) return
    setBusy(true)
    setError(null)
    setNotice(null)
    const { ok, body } = await post('/api/auth/verify-employee', { employeeNumber })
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
    if (busy) return
    setBusy(true)
    setError(null)
    const { ok, body } = await post('/api/auth/verify-employee/confirm', { code })
    if (!ok) {
      setBusy(false)
      setError(body.message || '확인하지 못했습니다. 다시 시도해 주세요.')
      return
    }
    // 서버가 새 상태로 다시 판단하도록 전체를 새로 읽는다.
    markUnlocked() // 방금 본인확인을 마쳤으니 앱 잠금 확인은 건너뛴다(앱이 아니면 영향 없음)
    window.location.assign('/dashboard')
  }

  async function signOut() {
    await createClient().auth.signOut()
    router.push('/login')
  }

  const employeeValid = /^\d{7}$/.test(employeeNumber)
  const codeValid = /^\d{6}$/.test(code)

  return (
    <Card>
      <div className="text-center mb-6">
        <div className="mx-auto mb-3 w-12 h-12 rounded-xl bg-primary-light flex items-center justify-center">
          {step === 'employee' ? (
            <IdCard size={24} className="text-primary-700" aria-hidden="true" />
          ) : (
            <MailCheck size={24} className="text-primary-700" aria-hidden="true" />
          )}
        </div>
        <h2 className="text-xl font-bold text-gray-900">본인확인</h2>
        <p className="text-sm text-gray-600 mt-1.5 leading-relaxed">
          한국농어촌공사 직원만 이용할 수 있습니다.
          <br />
          처음 한 번만 확인하면 됩니다.
        </p>
      </div>

      <ol className="flex items-center justify-center gap-2 text-xs font-medium mb-6" aria-label="진행 단계">
        <li className={step === 'employee' ? 'text-primary-700' : 'text-gray-500'}>1. 사번 입력</li>
        <li aria-hidden="true" className="text-gray-400">
          →
        </li>
        <li className={step === 'code' ? 'text-primary-700' : 'text-gray-500'}>2. 메일 코드 확인</li>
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

      {step === 'employee' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (employeeValid) requestCode()
          }}
        >
          <label htmlFor="employee-number" className="block text-sm font-semibold text-gray-900 mb-1.5">
            사번 (7자리)
          </label>
          <input
            id="employee-number"
            value={employeeNumber}
            onChange={(e) => setEmployeeNumber(e.target.value.replace(/\D/g, '').slice(0, 7))}
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            placeholder="예) 1234567"
            className="w-full h-12 px-4 rounded-btn border border-gray-300 bg-white text-lg tracking-widest text-gray-900 placeholder:text-gray-400 placeholder:tracking-normal focus:outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary/25"
          />
          <p className="text-[13px] text-gray-600 mt-2 leading-relaxed">
            사번에 등록된 회사 메일(@ekr.or.kr)로 6자리 코드를 보냅니다. 메일 주소는 입력하지 않습니다.
          </p>
          <Button type="submit" size="lg" className="w-full mt-5" loading={busy} disabled={!employeeValid}>
            코드 받기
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
            코드는 10분 동안 쓸 수 있습니다. 메일이 오지 않으면 스팸함을 확인하고, 그래도 없으면 사번을 다시
            확인하거나 관리자에게 문의해 주세요.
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
              setStep('employee')
              setError(null)
              setNotice(null)
            }}
          >
            사번 다시 입력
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
