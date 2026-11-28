'use client'

import { useRouter } from 'next/navigation'
import { DocumentUploader } from './DocumentUploader'
import type { DocumentScope } from '@/types/database.types'

/** 올리기 화면용 래퍼 — 끝나면 자료실의 해당 탭으로 돌아간다. */
export function UploadPanel({ scope, backHref }: { scope: DocumentScope; backHref: string }) {
  const router = useRouter()
  const back = () => router.push(backHref)
  return <DocumentUploader scope={scope} onCancel={back} doneLabel="자료실에서 보기" onDone={back} />
}
