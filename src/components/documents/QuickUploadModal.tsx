'use client'

import { Modal } from '@/components/ui/Modal'
import { DocumentUploader } from './DocumentUploader'

interface Props {
  open: boolean
  onClose: () => void
  onUploaded?: () => void
}

/** 질문 화면에서 자리를 떠나지 않고 내 문서를 올리는 창. */
export function QuickUploadModal({ open, onClose, onUploaded }: Props) {
  return (
    <Modal open={open} onClose={onClose} title="내 문서 올리기" size="lg">
      <DocumentUploader
        scope="personal"
        onUploaded={onUploaded}
        onCancel={onClose}
        doneLabel="질문하러 가기"
        onDone={onClose}
      />
    </Modal>
  )
}
