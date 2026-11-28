export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getCurrentUser, getCurrentProfile } from '@/lib/supabase/auth'
import { Header } from '@/components/layout/Header'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { UploadPanel } from '@/components/documents/UploadPanel'
import type { DocumentScope } from '@/types/database.types'

export default async function UploadPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string }>
}) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const profile = await getCurrentProfile()
  const isAdmin = profile?.role === 'admin'
  const { scope: requested } = await searchParams

  // 공용 자료는 관리자만 올릴 수 있다. 그 밖에는 모두 내 문서. (서버 API 도 같은 규칙으로 다시 확인한다)
  const scope: DocumentScope =
    isAdmin && requested !== 'personal' ? 'shared' : 'personal'
  const backHref = `/documents?tab=${scope === 'shared' ? 'shared' : 'mine'}`

  return (
    <div>
      <Header
        title={scope === 'shared' ? '공용 자료 올리기' : '내 문서 올리기'}
        actions={
          <Link href={backHref}>
            <Button variant="secondary" icon={<ArrowLeft size={16} />}>
              자료실로
            </Button>
          </Link>
        }
      />
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
        <Card padding="md">
          <UploadPanel scope={scope} backHref={backHref} />
        </Card>
      </div>
    </div>
  )
}
