'use client'

import { useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { Plus, Search, FileText, Trash2, RotateCw, Clock } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Card } from '@/components/ui/Card'
import { Badge, StatusBadge, CategoryBadge } from '@/components/ui/Badge'
import { Spinner } from '@/components/ui/Spinner'
import { Modal } from '@/components/ui/Modal'
import { daysLeft } from '@/lib/documents/limits'
import { formatBytes, resumeProcessing } from '@/lib/documents/upload-client'
import type { Document } from '@/types/database.types'

interface ListResponse {
  documents: Document[]
  usage?: { count: number; bytes: number; maxDocs: number; maxBytes: number }
  setupRequired?: boolean
  error?: string
}

const fetcher = (url: string) => fetch(url).then((r) => r.json() as Promise<ListResponse>)

/** 처리 중 상태가 이 시간 넘게 그대로면 멈춘 것으로 보고 "이어서 처리"를 보여준다. */
const STALLED_MS = 2 * 60 * 1000

interface Props {
  tab: 'shared' | 'mine'
  isAdmin: boolean
}

export function DocumentsClient({ tab, isAdmin }: Props) {
  const [search, setSearch] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<Document | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [resuming, setResuming] = useState<Record<string, string>>({})
  const [actionError, setActionError] = useState<string | null>(null)

  const isMine = tab === 'mine'
  const canManage = isMine || isAdmin
  const uploadHref = `/documents/upload?scope=${isMine ? 'personal' : 'shared'}`

  const params = new URLSearchParams({ tab })
  if (search.trim()) params.set('search', search.trim())

  const { data, mutate, isLoading } = useSWR<ListResponse>(`/api/documents?${params}`, fetcher, {
    // 올리는 중·처리 중인 문서가 있을 때만 5초마다 새로 읽는다.
    refreshInterval: (latest) =>
      latest?.documents?.some((d) => d.status === 'uploading' || d.status === 'processing') ? 5000 : 0,
  })

  const documents = data?.documents ?? []
  const usage = data?.usage

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    setActionError(null)
    try {
      const res = await fetch(`/api/documents/${deleteTarget.id}`, { method: 'DELETE' })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error || '삭제하지 못했습니다.')
      }
      setDeleteTarget(null)
      mutate()
    } catch (e) {
      setActionError((e as Error).message)
    } finally {
      setDeleting(false)
    }
  }

  async function handleResume(doc: Document) {
    setActionError(null)
    setResuming((prev) => ({ ...prev, [doc.id]: '처리 중…' }))
    try {
      await resumeProcessing(doc.id, (p) => {
        if (p.phase === 'processing' && p.total > 0) {
          setResuming((prev) => ({ ...prev, [doc.id]: `${p.done}/${p.total}` }))
        }
      })
    } catch (e) {
      setActionError(`${doc.original_name}: ${(e as Error).message}`)
    } finally {
      setResuming((prev) => {
        const next = { ...prev }
        delete next[doc.id]
        return next
      })
      mutate()
    }
  }

  function needsResume(doc: Document): boolean {
    if (!canManage || resuming[doc.id]) return false
    if (doc.status === 'error') return true
    if (doc.status === 'processing' || doc.status === 'uploading') {
      return Date.now() - new Date(doc.updated_at).getTime() > STALLED_MS
    }
    return false
  }

  return (
    <div>
      {data?.setupRequired && (
        <Card padding="md" className="mb-5 border-status-warning bg-status-warning-light">
          <p className="text-sm font-semibold text-status-warning-ink">자료실 기능을 준비하고 있습니다.</p>
          <p className="text-sm text-status-warning-ink mt-0.5">
            데이터베이스 업데이트가 끝나면 문서를 올리고 볼 수 있습니다.
          </p>
        </Card>
      )}

      {/* 내 문서 사용량 */}
      {isMine && usage && (
        <Card padding="md" className="mb-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <UsageMeter label="보관 건수" value={usage.count} max={usage.maxDocs} text={`${usage.count} / ${usage.maxDocs}건`} />
            <UsageMeter
              label="사용 용량"
              value={usage.bytes}
              max={usage.maxBytes}
              text={`${formatBytes(usage.bytes)} / ${formatBytes(usage.maxBytes)}`}
            />
          </div>
        </Card>
      )}

      <div className="mb-4 max-w-sm">
        <Input
          placeholder="파일 이름으로 찾기"
          aria-label="파일 이름으로 찾기"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          icon={<Search size={16} />}
        />
      </div>

      {actionError && (
        <p role="alert" className="mb-4 text-sm text-status-error-ink">
          {actionError}
        </p>
      )}

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner size="lg" />
        </div>
      ) : documents.length === 0 ? (
        <Card padding="lg" className="text-center py-14">
          <FileText size={40} className="text-gray-300 mx-auto mb-4" aria-hidden="true" />
          <p className="text-gray-900 font-semibold">
            {search.trim() ? '찾는 문서가 없습니다' : isMine ? '아직 올린 문서가 없습니다' : '아직 공용 자료가 없습니다'}
          </p>
          <p className="text-sm text-gray-600 mt-1">
            {search.trim()
              ? '다른 이름으로 찾아보세요.'
              : isMine
                ? '보고서나 검토 자료를 올리면 그 내용을 바탕으로 AI에게 질문할 수 있습니다.'
                : isAdmin
                  ? '설계기준, 인허가 절차 같은 자료를 올리면 모든 사용자의 AI 답변에 쓰입니다.'
                  : '관리자가 자료를 올리면 여기에 표시됩니다.'}
          </p>
          {canManage && !search.trim() && (
            <Link href={uploadHref} className="inline-block mt-5">
              <Button icon={<Plus size={16} />}>{isMine ? '내 문서 올리기' : '공용 자료 올리기'}</Button>
            </Link>
          )}
        </Card>
      ) : (
        <ul className="space-y-2.5">
          {documents.map((doc) => {
            const left = daysLeft(doc.expires_at)
            return (
              <li
                key={doc.id}
                className="flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-2 px-4 sm:px-5 py-3.5 rounded-card border border-gray-200 bg-white"
              >
                <FileText size={22} className="text-gray-400 shrink-0" aria-hidden="true" />
                <div className="flex-1 min-w-0 basis-[60%] sm:basis-auto">
                  <Link
                    href={`/documents/${doc.id}`}
                    className="font-semibold text-gray-900 hover:text-primary-700 line-clamp-1 break-all"
                  >
                    {doc.original_name}
                  </Link>
                  <p className="text-[13px] text-gray-600 mt-0.5">
                    {doc.file_type.toUpperCase()} · {formatBytes(doc.file_size_bytes)} ·{' '}
                    {new Date(doc.created_at).toLocaleDateString('ko-KR')} 올림
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {!isMine && <CategoryBadge category={doc.category} />}
                  {(doc.status !== 'ready' || canManage) && <StatusBadge status={doc.status} />}
                  {resuming[doc.id] && <Badge variant="warning">{resuming[doc.id]}</Badge>}
                  {isMine && left != null && (
                    <Badge variant={left <= 3 ? 'error' : 'default'}>
                      <Clock size={12} aria-hidden="true" />
                      {left <= 0 ? '오늘 삭제' : `D-${left}`}
                    </Badge>
                  )}
                </div>

                {canManage && (
                  <div className="flex items-center gap-1 ml-auto">
                    {needsResume(doc) && (
                      <Button variant="secondary" size="sm" icon={<RotateCw size={14} />} onClick={() => handleResume(doc)}>
                        이어서 처리
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(doc)}
                      aria-label={`${doc.original_name} 삭제`}
                      className="p-2 rounded text-gray-500 hover:text-status-error-ink hover:bg-status-error-light transition-colors"
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {canManage && (
        <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="문서 삭제" size="sm">
          <p className="text-sm text-gray-700 mb-6">
            <strong className="text-gray-900 break-all">{deleteTarget?.original_name}</strong>
            을(를) 삭제할까요? 삭제하면 AI 답변에 더 이상 쓰이지 않고, 되돌릴 수 없습니다.
          </p>
          <div className="flex gap-2 justify-end">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              취소
            </Button>
            <Button variant="danger" loading={deleting} onClick={handleDelete}>
              삭제
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function UsageMeter({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  const pct = Math.min(100, Math.round((value / max) * 100))
  const near = pct >= 80
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-gray-700">{label}</span>
        <span className={`text-sm font-semibold ${near ? 'text-status-error-ink' : 'text-gray-900'}`}>{text}</span>
      </div>
      <div
        className="mt-2 h-2 bg-gray-200 rounded-full overflow-hidden"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <div
          className={`h-full rounded-full ${near ? 'bg-status-error' : 'bg-primary-600'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
