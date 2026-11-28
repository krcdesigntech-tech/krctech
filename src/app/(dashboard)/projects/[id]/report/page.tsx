export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { TRIGGER_LABEL } from '@/lib/permit-engine/evaluate'
import { getCurrentUser } from '@/lib/supabase/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadProjectView } from '@/lib/projects/load'
import { PrintButton } from '@/components/projects/PrintButton'

const STATUS_LABEL = {
  pending: '대기',
  in_progress: '진행',
  completed: '완료',
  not_applicable: '해당 없음',
} as const

export default async function ProjectReportPage({ params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const view = await loadProjectView(createAdminClient(), params.id, user.id)
  if (view.missing || !view.project) notFound()

  const items = view.permits.filter((item) => item.status !== 'not_applicable')
  const today = new Date().toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })

  return (
    <div className="max-w-[800px] mx-auto px-6 py-8 bg-white min-h-screen text-gray-900">
      <div className="flex items-center justify-between gap-3 print:hidden mb-6">
        <Link href={`/projects/${view.project.id}`} className="text-sm text-primary-700 hover:underline">
          사업으로 돌아가기
        </Link>
        <PrintButton />
      </div>
      <p className="text-xs text-gray-500">한국농어촌공사 기후대응처 · {today} 기준</p>
      <h1 className="mt-2 text-2xl font-bold">{view.project.name}</h1>
      <p className="mt-1 text-sm text-gray-700">
        {view.project.project_type}
        {view.conditions ? ` · ${view.conditions.sido} ${view.conditions.sigungu}` : ''}
        {view.conditions ? ` · 부지 ${view.conditions.site_area_m2.toLocaleString('ko-KR')}㎡` : ''}
      </p>
      <h2 className="mt-8 text-lg font-bold">인허가 체크리스트</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm">확인된 규칙과 맞는 항목이 없습니다.</p>
      ) : (
        <ol className="mt-4 space-y-4">
          {items.map((item, index) => (
            <li key={item.id} className="border-b border-gray-200 pb-4">
              <p className="font-semibold">
                {index + 1}. {item.title}
                <span className="ml-2 text-sm font-medium text-gray-600">
                  {TRIGGER_LABEL[item.triggers]} · {STATUS_LABEL[item.status]}
                </span>
              </p>
              {item.rationale && <p className="mt-1 text-sm leading-6">{item.rationale}</p>}
              {item.references.length > 0 && (
                <p className="mt-1 text-sm text-gray-700">근거: {item.references.join(', ')}</p>
              )}
            </li>
          ))}
        </ol>
      )}
      <p className="mt-8 text-xs leading-5 text-gray-600">
        이 검토서는 관리자가 확인한 규칙과 입력한 사업 조건을 맞춘 업무 참고입니다. 법률 자문이 아니며, 확인되지 않은
        규칙은 목록에 나오지 않습니다. 브라우저의 인쇄로 PDF로 저장할 수 있습니다.
      </p>
    </div>
  )
}
