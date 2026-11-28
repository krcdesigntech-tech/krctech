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
      <Header title="새 사업" subtitle="여덟 가지 사업 유형 중 하나를 고르고 부지 조건을 입력합니다" />
      <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-8">
        <ProjectForm mode="create" />
      </div>
    </div>
  )
}
