export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Header } from '@/components/layout/Header'
import { Badge } from '@/components/ui/Badge'
import { PermitList } from '@/components/projects/PermitList'
import { ProjectActions } from '@/components/projects/ProjectActions'
import { getCurrentUser } from '@/lib/supabase/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadProjectView } from '@/lib/projects/load'
import { ProjectGuidelines } from '@/components/guidelines/ProjectGuidelines'

export default async function ProjectPage({ params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const view = await loadProjectView(createAdminClient(), params.id, user.id)
  if (view.missing) notFound()

  return (
    <div>
      <Header
        title={view.project?.name ?? '내 사업'}
        subtitle={view.project?.project_type ?? '조사설계 인허가 검토'}
        actions={
          view.project ? (
            <div className="flex gap-2">
              <Link
                href={`/projects/${view.project.id}/edit`}
                className="inline-flex h-10 items-center rounded-btn border border-gray-200 bg-white px-3 text-sm font-medium text-gray-800"
              >
                조건 수정
              </Link>
              <Link
                href={`/projects/${view.project.id}/report`}
                className="inline-flex h-10 items-center rounded-btn bg-primary-600 px-3 text-sm font-medium text-white"
              >
                검토서
              </Link>
            </div>
          ) : null
        }
      />
      <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-8 space-y-6">
        {view.setupRequired && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-gray-800">
            운영 데이터베이스에 사업 테이블이 없습니다.
          </p>
        )}
        {view.error && <p className="text-sm text-status-error">{view.error}</p>}
        {view.project && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
              {view.conditions && (
                <span>
                  {view.conditions.sido} {view.conditions.sigungu} · 부지 {view.conditions.site_area_m2.toLocaleString('ko-KR')}㎡
                </span>
              )}
              <Badge>{view.project.status === 'archived' ? '보관' : '진행'}</Badge>
            </div>
            {view.project.description && <p className="text-sm leading-6 text-gray-700">{view.project.description}</p>}
            <section>
              <h2 className="mb-3 text-base font-bold text-gray-900">인허가 체크리스트</h2>
              <PermitList projectId={view.project.id} items={view.permits} />
            </section>
            <ProjectGuidelines
              db={createAdminClient()}
              projectType={view.conditions?.project_type ?? view.project.project_type}
              sido={view.conditions?.sido}
              sigungu={view.conditions?.sigungu}
            />
            <ProjectActions projectId={view.project.id} archived={view.project.status === 'archived'} />
          </>
        )}
      </div>
    </div>
  )
}
