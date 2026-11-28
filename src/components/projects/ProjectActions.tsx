'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'

export function ProjectActions({ projectId, archived }: { projectId: string; archived: boolean }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState<'archive' | 'delete' | null>(null)

  async function archive() {
    setLoading('archive')
    setError(null)
    const res = await fetch(`/api/projects/${projectId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: archived ? 'active' : 'archived' }),
    })
    setLoading(null)
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      setError(body.error ?? '상태를 바꾸지 못했습니다.')
      return
    }
    router.refresh()
  }

  async function remove() {
    if (!window.confirm('이 사업과 체크리스트를 삭제합니다. 되돌릴 수 없습니다.')) return
    setLoading('delete')
    setError(null)
    const res = await fetch(`/api/projects/${projectId}`, { method: 'DELETE' })
    setLoading(null)
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      setError(body.error ?? '삭제하지 못했습니다.')
      return
    }
    router.push('/projects')
    router.refresh()
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-4">
      <Button type="button" variant="secondary" loading={loading === 'archive'} onClick={archive}>
        {archived ? '보관 해제' : '보관'}
      </Button>
      <Button type="button" variant="danger" loading={loading === 'delete'} onClick={remove}>
        삭제
      </Button>
      {error && (
        <p role="alert" className="text-sm text-status-error">
          {error}
        </p>
      )}
    </div>
  )
}
