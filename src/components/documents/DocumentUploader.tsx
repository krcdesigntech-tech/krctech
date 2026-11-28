'use client'

import { useCallback, useState } from 'react'
import { useDropzone, type FileRejection } from 'react-dropzone'
import { Upload, FileText, X, CheckCircle, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { CATEGORY_LABELS } from '@/components/ui/Badge'
import {
  ACCEPTED_FILE_TYPES,
  formatBytes,
  uploadAndProcess,
  resumeProcessing,
  ProcessingFailedError,
  type UploadProgress,
} from '@/lib/documents/upload-client'
import {
  ADMIN_FILE_LIMIT_BYTES,
  USER_FILE_LIMIT_BYTES,
  USER_MAX_DOCS,
  USER_RETENTION_DAYS,
} from '@/lib/documents/limits'
import type { DocumentCategory, DocumentScope } from '@/types/database.types'

type ItemStatus = 'idle' | 'uploading' | 'processing' | 'done' | 'error'

interface FileItem {
  key: string
  file: File
  category: DocumentCategory
  status: ItemStatus
  done: number
  total: number
  note?: string
  error?: string
  /** 원본이 이미 올라간 문서 — 다시 시도할 때 새로 올리지 않고 이어서 처리한다. */
  documentId?: string
}

interface Props {
  /** shared = 공용 자료(관리자만), personal = 내 문서 */
  scope: DocumentScope
  /** 한 건이라도 올라가 처리가 끝나면 호출 */
  onUploaded?: () => void
  onCancel?: () => void
  /** 모두 끝났을 때 보일 버튼 */
  doneLabel?: string
  onDone?: () => void
}

const MB = 1024 * 1024

export function DocumentUploader({ scope, onUploaded, onCancel, doneLabel = '닫기', onDone }: Props) {
  const [items, setItems] = useState<FileItem[]>([])
  const [busy, setBusy] = useState(false)
  const [rejected, setRejected] = useState<string | null>(null)

  const isShared = scope === 'shared'
  const maxSize = isShared ? ADMIN_FILE_LIMIT_BYTES : USER_FILE_LIMIT_BYTES

  const onDrop = useCallback(
    (accepted: File[], rejections: FileRejection[]) => {
      setRejected(
        rejections.length
          ? `올릴 수 없는 파일 ${rejections.length}개를 제외했습니다. (형식 또는 ${maxSize / MB}MB 초과)`
          : null
      )
      setItems((prev) => [
        ...prev,
        ...accepted.map((file) => ({
          key: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          category: 'other' as DocumentCategory,
          status: 'idle' as ItemStatus,
          done: 0,
          total: 0,
        })),
      ])
    },
    [maxSize]
  )

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPTED_FILE_TYPES,
    maxSize,
    multiple: true,
    disabled: busy,
  })

  function patch(key: string, updates: Partial<FileItem>) {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...updates } : it)))
  }

  async function start() {
    const queue = items.filter((it) => it.status === 'idle' || it.status === 'error')
    if (!queue.length) return
    setBusy(true)
    // 서버가 "동시에 1건"만 처리하도록 제한하므로 한 파일씩 차례로 올린다.
    for (const it of queue) {
      patch(it.key, { status: 'uploading', error: undefined })
      try {
        const onProgress = (p: UploadProgress) => {
          if (p.phase === 'processing') patch(it.key, { status: 'processing', done: p.done, total: p.total })
        }
        const { truncated } = it.documentId
          ? await resumeProcessing(it.documentId, onProgress)
          : await uploadAndProcess(
              it.file,
              { scope, category: isShared ? it.category : undefined },
              onProgress
            )
        patch(it.key, {
          status: 'done',
          note: truncated ? '문서가 길어 앞부분만 답변에 사용됩니다.' : undefined,
        })
        onUploaded?.()
      } catch (e) {
        patch(it.key, {
          status: 'error',
          error: e instanceof Error ? e.message : '올리는 중 오류가 났습니다.',
          documentId: e instanceof ProcessingFailedError ? e.documentId : it.documentId,
        })
      }
    }
    setBusy(false)
  }

  const pending = items.filter((it) => it.status === 'idle' || it.status === 'error').length
  const allDone = items.length > 0 && items.every((it) => it.status === 'done')

  return (
    <div>
      <div
        {...getRootProps()}
        className={`px-6 py-8 border-2 border-dashed rounded-card text-center transition-colors ${
          busy ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
        } ${
          isDragActive
            ? 'border-primary-600 bg-primary-light'
            : 'border-gray-300 hover:border-primary-600 hover:bg-primary-50'
        }`}
      >
        <input {...getInputProps()} aria-label="올릴 파일 선택" />
        <Upload size={30} className={`mx-auto mb-3 ${isDragActive ? 'text-primary-600' : 'text-gray-400'}`} />
        <p className="font-semibold text-gray-800">
          {isDragActive ? '여기에 놓으세요' : '파일을 끌어다 놓거나 눌러서 선택하세요'}
        </p>
        <p className="text-sm text-gray-600 mt-2">
          PDF · DOCX · XLSX · HWPX, 파일당 최대 {maxSize / MB}MB
        </p>
      </div>

      <ul className="mt-3 space-y-1 text-sm text-gray-600 list-disc pl-5">
        {isShared ? (
          <li>공용 자료는 모든 사용자의 AI 답변에 근거로 쓰이며, 삭제할 때까지 보관됩니다.</li>
        ) : (
          <>
            <li>내 문서는 <strong className="text-gray-900">내 질문에만</strong> 쓰이고 다른 사람에게 보이지 않습니다.</li>
            <li>
              올린 날부터 <strong className="text-gray-900">{USER_RETENTION_DAYS}일 뒤 자동 삭제</strong>되며, 최대{' '}
              {USER_MAX_DOCS}건까지 보관할 수 있습니다.
            </li>
          </>
        )}
        <li>스캔한 이미지 PDF와 옛 HWP 파일은 읽지 못합니다. HWP는 HWPX로 바꿔 올려 주세요.</li>
      </ul>

      {rejected && (
        <p role="alert" className="mt-3 text-sm text-status-error-ink">
          {rejected}
        </p>
      )}

      {items.length > 0 && (
        <ul className="mt-4 space-y-2">
          {items.map((it) => (
            <li key={it.key} className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 bg-white">
              <FileText size={20} className="text-gray-400 shrink-0" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">{it.file.name}</p>
                <p className="text-xs text-gray-600">
                  {formatBytes(it.file.size)}
                  {it.status === 'uploading' && ' · 올리는 중…'}
                  {it.status === 'processing' &&
                    (it.total > 0
                      ? ` · AI가 읽는 중 ${it.done}/${it.total}`
                      : ' · AI가 읽을 준비를 하는 중…')}
                  {it.status === 'done' && (it.note ? ` · ${it.note}` : ' · 준비 완료')}
                </p>
                {it.status === 'processing' && it.total > 0 && (
                  <div
                    className="mt-1.5 h-1.5 bg-gray-100 rounded-full overflow-hidden"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={it.total}
                    aria-valuenow={it.done}
                  >
                    <div
                      className="h-full bg-primary-600 rounded-full transition-all"
                      style={{ width: `${Math.round((it.done / it.total) * 100)}%` }}
                    />
                  </div>
                )}
                {it.status === 'error' && (
                  <p role="alert" className="text-xs text-status-error-ink mt-0.5 flex items-start gap-1">
                    <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                    {it.error}
                  </p>
                )}
              </div>

              {isShared && it.status === 'idle' && (
                <select
                  value={it.category}
                  onChange={(e) => patch(it.key, { category: e.target.value as DocumentCategory })}
                  aria-label="분류"
                  className="text-xs border border-gray-300 rounded-btn px-2 py-1.5 text-gray-800 bg-white"
                >
                  {(Object.entries(CATEGORY_LABELS) as [DocumentCategory, string][]).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
              {it.status === 'done' && (
                <CheckCircle size={18} className="text-status-success-ink shrink-0" aria-label="완료" />
              )}
              {(it.status === 'idle' || it.status === 'error') && !busy && (
                <button
                  type="button"
                  onClick={() => setItems((prev) => prev.filter((x) => x.key !== it.key))}
                  aria-label={`${it.file.name} 목록에서 빼기`}
                  className="p-1.5 rounded text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors"
                >
                  <X size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 flex gap-2 justify-end">
        {allDone ? (
          <Button onClick={onDone}>{doneLabel}</Button>
        ) : (
          <>
            {onCancel && (
              <Button variant="secondary" onClick={onCancel} disabled={busy}>
                취소
              </Button>
            )}
            <Button onClick={start} loading={busy} disabled={pending === 0} icon={<Upload size={16} />}>
              {busy ? '올리는 중…' : pending > 0 ? `${pending}개 올리기` : '파일을 선택하세요'}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
