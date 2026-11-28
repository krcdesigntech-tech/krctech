/**
 * 브라우저에서 문서를 올리고 처리 완료까지 이어서 호출하는 공용 로직.
 * 업로드 화면과 질문 화면의 "내 문서 올리기" 창이 함께 쓴다.
 */
import type { DocumentCategory, DocumentScope } from '@/types/database.types'

export const ACCEPTED_FILE_TYPES = {
  'application/pdf': ['.pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/haansofthwpx': ['.hwpx'],
}

export type UploadProgress =
  | { phase: 'uploading' }
  | { phase: 'processing'; done: number; total: number }
  | { phase: 'done'; truncated: boolean }

interface ProcessResponse {
  status?: 'processing' | 'ready'
  done?: number
  total?: number
  truncated?: boolean
  error?: string
}

const MAX_CONSECUTIVE_FAILURES = 3
/** 처리 호출 반복 상한 — 한 번에 약 35초씩이므로 넉넉히 잡아 무한 반복만 막는다. */
const MAX_ROUNDS = 200

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** 문서가 준비될 때까지 처리 API 를 이어서 호출한다. 일시적 실패는 3번까지 다시 시도. */
export async function resumeProcessing(
  documentId: string,
  onProgress?: (p: UploadProgress) => void
): Promise<{ truncated: boolean }> {
  let failures = 0
  let truncated = false

  for (let round = 0; round < MAX_ROUNDS; round++) {
    let body: ProcessResponse = {}
    let ok = false
    try {
      const res = await fetch(`/api/process/${documentId}`, { method: 'POST' })
      body = (await res.json().catch(() => ({}))) as ProcessResponse
      ok = res.ok
      // 권한·존재 문제는 다시 시도해도 같으므로 바로 끝낸다.
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        throw new FatalError(body.error || '문서를 처리할 수 없습니다.')
      }
    } catch (e) {
      if (e instanceof FatalError) throw e
    }

    if (!ok) {
      failures++
      if (failures >= MAX_CONSECUTIVE_FAILURES) {
        throw new Error(body.error || '문서 처리에 실패했습니다. 잠시 후 "이어서 처리"를 눌러 주세요.')
      }
      await sleep(2000 * failures)
      continue
    }

    failures = 0
    truncated = truncated || !!body.truncated
    if (body.status === 'ready') {
      onProgress?.({ phase: 'done', truncated })
      return { truncated }
    }
    onProgress?.({ phase: 'processing', done: body.done ?? 0, total: body.total ?? 0 })
  }
  throw new Error('문서 처리가 너무 오래 걸립니다. 잠시 후 "이어서 처리"를 눌러 주세요.')
}

class FatalError extends Error {}

/** 원본은 올라갔지만 처리에서 실패한 경우 — documentId 로 이어서 처리할 수 있다. */
export class ProcessingFailedError extends Error {
  constructor(
    message: string,
    public readonly documentId: string
  ) {
    super(message)
  }
}

export async function uploadAndProcess(
  file: File,
  opts: { scope?: DocumentScope; category?: DocumentCategory },
  onProgress?: (p: UploadProgress) => void
): Promise<{ documentId: string; truncated: boolean }> {
  onProgress?.({ phase: 'uploading' })
  const mimeType = file.type || 'application/octet-stream'

  const urlRes = await fetch('/api/documents/upload-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: file.name,
      mimeType,
      fileSizeBytes: file.size,
      category: opts.category,
      scope: opts.scope,
    }),
  })
  const urlBody = await urlRes.json().catch(() => ({}))
  if (!urlRes.ok) throw new Error(urlBody.error || '업로드를 시작하지 못했습니다.')

  const { uploadUrl, documentId } = urlBody as { uploadUrl: string; documentId: string }

  // 네트워크 오류(fetch 예외)와 실패 응답 모두 "올라가지 않음"으로 처리한다.
  const putOk = await fetch(uploadUrl, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': mimeType },
  })
    .then((r) => r.ok)
    .catch(() => false)
  if (!putOk) {
    // 원본이 올라가지 않은 문서 기록은 남기지 않는다(남으면 다음 올리기를 막는다).
    await fetch(`/api/documents/${documentId}`, { method: 'DELETE' }).catch(() => {})
    throw new Error('파일을 올리지 못했습니다. 네트워크 상태를 확인해 주세요.')
  }

  onProgress?.({ phase: 'processing', done: 0, total: 0 })
  try {
    const { truncated } = await resumeProcessing(documentId, onProgress)
    return { documentId, truncated }
  } catch (e) {
    throw new ProcessingFailedError((e as Error).message, documentId)
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
