'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { createClient } from '@/lib/supabase/client'

/** 계정 삭제(회원 탈퇴). 확인 문구를 직접 입력해야 진행된다. */
export function DeleteAccountButton({ variant = 'link' }: { variant?: 'link' | 'button' }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: text.trim() }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || '계정을 삭제하지 못했습니다.')
      await createClient().auth.signOut().catch(() => undefined)
      window.location.assign('/login')
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      {variant === 'button' ? (
        <Button variant="secondary" className="w-full" onClick={() => setOpen(true)}>
          계정 삭제
        </Button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-xs text-gray-600 underline underline-offset-2 hover:text-status-error-ink"
        >
          계정 삭제
        </button>
      )}

      <Modal open={open} onClose={() => !busy && setOpen(false)} title="계정 삭제" size="sm">
        <div className="text-sm text-gray-700 space-y-2 mb-4">
          <p>계정을 삭제하면 아래 내용이 모두 지워지고 되돌릴 수 없습니다.</p>
          <ul className="list-disc pl-5 space-y-0.5">
            <li>로그인 계정과 회원정보(회사 메일 인증 정보 포함)</li>
            <li>내 사업, 내가 올린 문서</li>
            <li>농공AI 질문 기록, 기술사노트·3급TEST 학습 기록</li>
          </ul>
          <p>다시 이용하려면 새로 로그인해 본인확인을 받아야 합니다.</p>
        </div>
        <label htmlFor="delete-confirm" className="block text-sm font-medium text-gray-900 mb-1.5">
          계속하려면 <strong>삭제</strong> 라고 입력해 주세요.
        </label>
        <input
          id="delete-confirm"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoComplete="off"
          className="w-full h-11 px-3 rounded-btn border border-gray-300 bg-white text-base text-gray-900 focus:outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary/25"
        />
        {error && (
          <p role="alert" className="mt-2 text-sm text-status-error-ink">
            {error}
          </p>
        )}
        <div className="flex gap-2 justify-end mt-5">
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
            취소
          </Button>
          <Button variant="danger" loading={busy} disabled={text.trim() !== '삭제'} onClick={remove}>
            계정 삭제
          </Button>
        </div>
      </Modal>
    </>
  )
}
