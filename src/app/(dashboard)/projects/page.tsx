export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Header } from '@/components/layout/Header'
import { Badge } from '@/components/ui/Badge'
import { getCurrentUser } from '@/lib/supabase/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { isMissingProjectSchema } from '@/lib/projects/conditions'

interface ProjectRow {
  id: string
  name: string
  project_type: string | null
  status: string
  updated_at: string
}

export default async function ProjectsPage({ searchParams }: { searchParams?: { archived?: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const showArchived = searchParams?.archived === '1'
  const db = createAdminClient()
  const { data, error } = await db
    .from('projects')
    .select('id, name, project_type, status, updated_at')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false })

  const setupRequired = Boolean(error && isMissingProjectSchema(error))
  const projects = ((data ?? []) as ProjectRow[]).filter((p) => showArchived || p.status !== 'archived')

  const counts = new Map<string, { open: number; mandatory: number }>()
  if (!error && projects.length) {
    const { data: permits } = await db
      .from('project_permits')
      .select('project_id, triggers, status')
      .in(
        'project_id',
        projects.map((p) => p.id)
      )
    for (const row of permits ?? []) {
      if (row.status === 'not_applicable' || row.status === 'completed') continue
      const cur = counts.get(row.project_id) ?? { open: 0, mandatory: 0 }
      cur.open += 1
      if (row.triggers === 'mandatory') cur.mandatory += 1
      counts.set(row.project_id, cur)
    }
  }

  return (
    <div>
      <Header
        title="내 사업"
        subtitle="조건을 넣으면 확인된 인허가 규칙으로 체크리스트가 나옵니다"
        rightLabel="한국농어촌공사 기후대응처"
        actions={
          <Link
            href="/projects/new"
            className="inline-flex h-10 items-center rounded-btn bg-primary-600 px-4 text-sm font-medium text-white hover:bg-primary-700"
          >
            새 사업
          </Link>
        }
      />
      <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-8 space-y-4">
        {setupRequired && <SetupNotice />}
        {error && !setupRequired && <p className="text-sm text-status-error">{error.message}</p>}
        {!setupRequired && projects.length === 0 && (
          <p className="text-sm leading-6 text-gray-700">
            등록된 사업이 없습니다. 사업 유형과 부지 조건을 넣으면, 관리자가 확인해 둔 규칙에 해당하는 인허가 항목만 추려집니다.
          </p>
        )}
        <ul className="space-y-3">
          {projects.map((project) => {
            const count = counts.get(project.id)
            return (
              <li key={project.id}>
                <Link
                  href={`/projects/${project.id}`}
                  className="block rounded-lg border border-gray-200 bg-white px-4 py-4 hover:border-primary-600"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-semibold text-gray-900">{project.name}</h2>
                    {project.project_type && <Badge>{project.project_type}</Badge>}
                    {project.status === 'archived' && <Badge variant="default">보관</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-gray-600">
                    {count ? `남은 항목 ${count.open}건 · 필수 ${count.mandatory}건` : '남은 체크리스트 없음'}
                  </p>
                </Link>
              </li>
            )
          })}
        </ul>
        <p className="text-sm">
          <Link href={showArchived ? '/projects' : '/projects?archived=1'} className="text-primary-700 hover:underline">
            {showArchived ? '보관 사업 숨기기' : '보관한 사업 보기'}
          </Link>
        </p>
      </div>
    </div>
  )
}

function SetupNotice() {
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-6 text-gray-800">
      화면은 준비됐지만 운영 데이터베이스에 사업 테이블이 없습니다. kapk 프로젝트 계정으로 Supabase에 로그인한 뒤
      00019부터 00023 마이그레이션을 적용해야 사업을 저장할 수 있습니다.
    </div>
  )
}
