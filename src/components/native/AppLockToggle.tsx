'use client'

import { useEffect, useState } from 'react'
import { Fingerprint } from 'lucide-react'
import { isNativeApp } from '@/lib/native/bridge'
import { canUseAppLock, isAppLockEnabled, setAppLockEnabled } from '@/lib/native/app-lock'

/**
 * 더보기의 '앱 잠금' 스위치. 앱(iOS·Android)에서만 보인다.
 * 설정은 이 기기에만 저장된다.
 */
export function AppLockToggle() {
  const [visible, setVisible] = useState(false)
  const [available, setAvailable] = useState(true)
  const [on, setOn] = useState(true)

  useEffect(() => {
    if (!isNativeApp()) return
    setVisible(true)
    setOn(isAppLockEnabled())
    canUseAppLock().then(setAvailable)
  }, [])

  if (!visible) return null

  return (
    <section aria-label="앱 설정">
      <h2 className="px-1 mb-2 text-sm font-bold text-gray-700">앱 설정</h2>
      <div className="rounded-card border border-gray-200 bg-white px-4 py-3.5 flex items-center gap-3.5">
        <span className="w-10 h-10 rounded-lg bg-primary-light flex items-center justify-center shrink-0">
          <Fingerprint size={20} className="text-primary-700" aria-hidden="true" />
        </span>
        <span className="flex-1 min-w-0">
          <span id="app-lock-label" className="block font-semibold text-gray-900">
            앱 잠금
          </span>
          <span className="block text-[13px] text-gray-600">
            {available
              ? '앱을 열 때와 5분 넘게 나갔다 올 때 Face ID·지문으로 확인합니다.'
              : '이 기기에 생체인증이나 화면 잠금이 설정돼 있지 않아 쓸 수 없습니다.'}
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on && available}
          aria-labelledby="app-lock-label"
          disabled={!available}
          onClick={() => {
            const next = !on
            setOn(next)
            setAppLockEnabled(next)
          }}
          className={`relative shrink-0 w-12 h-7 rounded-full transition-colors disabled:opacity-40 ${
            on && available ? 'bg-primary-600' : 'bg-gray-300'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${
              on && available ? 'translate-x-5' : ''
            }`}
          />
        </button>
      </div>
    </section>
  )
}
