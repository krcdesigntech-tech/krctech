export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { Header } from '@/components/layout/Header'
import { ProjectForm } from '@/components/projects/ProjectForm'
import { getCurrentUser } from '@/lib/supabase/auth'

export default async function NewProjectPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  return (
    <div>
      <Header
        title="새 사업"
        subtitle="사업개요와 편입용지조서를 올려 주세요. 문서에 없는 내용은 추가 정보에 입력합니다."
      />
      <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-8">
        <ProjectForm mode="create" />
      </div>
    </div>
  )
}
