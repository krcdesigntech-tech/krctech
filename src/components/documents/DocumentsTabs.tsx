'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { Button } from '@/components/ui/Button'
import { DocumentsClient } from './DocumentsClient'
import { LawLibrary } from './LawLibrary'

export type DocumentsTab = 'shared' | 'mine' | 'laws'

interface Props {
  isAdmin: boolean
  initialTab?: DocumentsTab
}

const TAB_LABELS: [DocumentsTab, string, string][] = [
  ['shared', '공용 자료', '관리자가 올린 자료입니다. 모든 사용자의 AI 답변에 근거로 쓰입니다.'],
  ['mine', '내 문서', '내가 올린 문서입니다. 내 질문에만 쓰이고 30일 뒤 자동으로 삭제됩니다.'],
  ['laws', '법령', 'AI가 근거로 쓰는 법령 목록입니다.'],
]

/** 자료실 — AI 가 답변 근거로 쓰는 자료를 한곳에서 본다. */
export function DocumentsTabs({ isAdmin, initialTab = 'shared' }: Props) {
  const router = useRouter()
  const [tab, setTab] = useState<DocumentsTab>(initialTab)

  function select(next: DocumentsTab) {
    setTab(next)
    // 새로고침·공유에도 같은 탭이 열리도록 주소에 남긴다.
    router.replace(`/documents?tab=${next}`, { scroll: false })
  }

  const description = TAB_LABELS.find(([key]) => key === tab)![2]
  const uploadHref =
    tab === 'mine' ? '/documents/upload?scope=personal' : '/documents/upload?scope=shared'
  const canUpload = tab === 'mine' || (tab === 'shared' && isAdmin)

  return (
    <div>
      <Header
        title="자료실"
        actions={
          canUpload ? (
            <Link href={uploadHref}>
              <Button icon={<Plus size={16} />}>
                {tab === 'mine' ? '내 문서 올리기' : '공용 자료 올리기'}
              </Button>
            </Link>
          ) : undefined
        }
      />

      <div className="bg-white border-b border-gray-200 px-4 sm:px-6">
        <div role="tablist" aria-label="자료 종류" className="max-w-container mx-auto flex overflow-x-auto">
          {TAB_LABELS.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => select(key)}
              className={`px-5 py-3.5 text-[15px] border-b-2 whitespace-nowrap transition-colors ${
                tab === key
                  ? 'border-primary-600 text-primary-700 font-bold'
                  : 'border-transparent text-gray-600 font-medium hover:text-gray-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-container mx-auto px-4 sm:px-6 py-6">
        <p className="text-sm text-gray-700 mb-5">{description}</p>
        {tab === 'laws' ? (
          <LawLibrary />
        ) : (
          <DocumentsClient key={tab} tab={tab} isAdmin={isAdmin} />
        )}
      </div>
    </div>
  )
}
