export const dynamic = 'force-dynamic'

import { notFound, redirect } from 'next/navigation'
import { Header } from '@/components/layout/Header'
import { ProjectForm } from '@/components/projects/ProjectForm'
import { getCurrentUser } from '@/lib/supabase/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadProjectView } from '@/lib/projects/load'

export default async function EditProjectPage({ params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const view = await loadProjectView(createAdminClient(), params.id, user.id)
  if (view.missing) notFound()
  if (!view.project || !view.conditions) {
    return (
      <div className="max-w-[880px] mx-auto px-4 py-8 text-sm text-gray-700">
        {view.setupRequired ? '운영 데이터베이스에 사업 테이블이 없습니다.' : '조건을 불러오지 못했습니다.'}
      </div>
    )
  }

  return (
    <div>
      <Header title="조건 수정" subtitle={view.project.name} />
      <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-8">
        <ProjectForm
          mode="edit"
          projectId={view.project.id}
          initialName={view.project.name}
          initialDescription={view.project.description ?? ''}
          initialConditions={view.conditions}
        />
      </div>
    </div>
  )
}
