'use client'

import { useState } from 'react'
import { Check, Circle } from 'lucide-react'
import { saveNotesRead } from './read-client'

/** 항목 화면의 읽음 표시 버튼. */
export function ReadToggle({ bookId, anchor, initialRead }: { bookId: string; anchor: string; initialRead: boolean }) {
  const [read, setRead] = useState(initialRead)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle() {
    if (busy) return
    const next = !read
    setBusy(true)
    setError(null)
    setRead(next)
    try {
      await saveNotesRead(bookId, [anchor], next)
    } catch (e) {
      setRead(!next)
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={read}
        disabled={busy}
        className={`inline-flex items-center justify-center gap-2 h-10 px-4 rounded-btn border text-sm font-semibold transition-colors w-full sm:w-auto ${
          read
            ? 'border-status-success bg-status-success-light text-status-success-ink'
            : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-100'
        }`}
      >
        {read ? <Check size={16} strokeWidth={3} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
        {read ? '읽음' : '읽음으로 표시'}
      </button>
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-status-error-ink">
          {error}
        </p>
      )}
    </div>
  )
}
