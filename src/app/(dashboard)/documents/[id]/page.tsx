export const dynamic = 'force-dynamic'

import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, FileText, MessageSquare } from 'lucide-react'
import { getCurrentUser } from '@/lib/supabase/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { Header } from '@/components/layout/Header'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge, StatusBadge, CategoryBadge } from '@/components/ui/Badge'
import { canViewDocument } from '@/lib/documents/access'
import { daysLeft } from '@/lib/documents/limits'
import { formatBytes } from '@/lib/documents/upload-client'
import type { Document } from '@/types/database.types'

export default async function DocumentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const { data } = await createAdminClient().from('documents').select('*').eq('id', id).maybeSingle()
  const doc = data as Document | null

  // 공용 자료는 누구나, 개인 문서는 본인만 볼 수 있다.
  if (!doc || !canViewDocument(doc, user.id)) notFound()

  const isShared = doc.scope === 'shared'
  const left = daysLeft(doc.expires_at)
  const backHref = `/documents?tab=${isShared ? 'shared' : 'mine'}`

  const details: { label: string; value: React.ReactNode }[] = [
    {
      label: '구분',
      value: isShared ? <Badge variant="teal">공용 자료</Badge> : <Badge variant="amber">내 문서</Badge>,
    },
    { label: '상태', value: <StatusBadge status={doc.status} /> },
    ...(isShared ? [{ label: '분류', value: <CategoryBadge category={doc.category} /> }] : []),
    { label: '파일 형식', value: doc.file_type.toUpperCase() },
    { label: '파일 크기', value: formatBytes(doc.file_size_bytes) },
    { label: '쪽수', value: doc.page_count ? `${doc.page_count}쪽` : '-' },
    {
      label: '올린 날',
      value: new Date(doc.created_at).toLocaleDateString('ko-KR', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    },
    {
      label: '보관 기한',
      value:
        left == null
          ? '삭제할 때까지 보관'
          : `${new Date(doc.expires_at!).toLocaleDateString('ko-KR')}까지 (D-${Math.max(left, 0)})`,
    },
  ]

  return (
    <div>
      <Header
        title="문서 정보"
        actions={
          <Link href={backHref}>
            <Button variant="secondary" icon={<ArrowLeft size={16} />}>
              목록으로
            </Button>
          </Link>
        }
      />
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
        <Card padding="none" className="mb-6">
          <div className="p-6 border-b border-gray-200 flex items-start gap-4">
            <div className="w-12 h-12 bg-primary-light rounded-xl flex items-center justify-center shrink-0">
              <FileText size={24} className="text-primary-700" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-gray-900 break-all">{doc.original_name}</h2>
              {doc.description && <p className="text-sm text-gray-600 mt-1">{doc.description}</p>}
            </div>
          </div>

          <dl className="divide-y divide-gray-200">
            {details.map(({ label, value }) => (
              <div key={label} className="flex items-center px-6 py-3.5">
                <dt className="w-28 text-sm text-gray-600 shrink-0">{label}</dt>
                <dd className="text-sm text-gray-900 flex-1">{value}</dd>
              </div>
            ))}
          </dl>

          {doc.error_message && doc.status === 'error' && (
            <div role="alert" className="m-6 px-4 py-3 bg-status-error-light rounded-btn">
              <p className="text-sm text-status-error-ink">{doc.error_message}</p>
              <p className="text-sm text-status-error-ink mt-1">
                목록에서 &ldquo;이어서 처리&rdquo;를 눌러 다시 시도할 수 있습니다.
              </p>
            </div>
          )}
        </Card>

        {doc.status === 'ready' && (
          <Link href="/dashboard">
            <Button className="w-full" size="lg" icon={<MessageSquare size={18} />}>
              이 자료로 AI에게 질문하기
            </Button>
          </Link>
        )}
      </div>
    </div>
  )
}
