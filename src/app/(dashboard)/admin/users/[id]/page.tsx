export const dynamic = 'force-dynamic'

import { notFound } from 'next/navigation'
import { AdminHeader, Empty, Panel, StatusBadge, companyAccount } from '@/components/admin/AdminBits'
import { EventRow } from '@/components/admin/EventRow'
import {
  WINDOW_DAYS,
  countByDetail,
  formatKst,
  loadEvents,
  loadPerson,
  requireAdminPage,
} from '@/lib/admin/activity'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function AdminUserDetailPage({ params }: { params: { id: string } }) {
  await requireAdminPage()
  if (!UUID.test(params.id)) notFound()
  const person = await loadPerson(params.id)
  if (!person) notFound()

  const [views, questions, logins, documents] = await Promise.all([
    loadEvents('views', { userId: person.id, limit: 300 }),
    loadEvents('questions', { userId: person.id, limit: 100 }),
    loadEvents('logins', { userId: person.id, limit: 50 }),
    loadEvents('documents', { userId: person.id, limit: 50 }),
  ])
  const screens = countByDetail(views)
  const lastSeen = [views[0]?.at, questions[0]?.at, logins[0]?.at].filter(Boolean).sort().pop()

  const facts: Array<[string, React.ReactNode]> = [
    ['회사 계정', companyAccount(person) ?? '없음 (본인확인 전)'],
    ['구글 계정', person.email ?? '-'],
    ['부서', person.department ?? '-'],
    ['가입', formatKst(person.created_at, true)],
    ['본인확인', person.verified_at ? formatKst(person.verified_at, true) : '-'],
    ['마지막 활동', lastSeen ? formatKst(lastSeen, true) : '-'],
  ]

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-5 md:p-8">
      <AdminHeader title={person.full_name || person.email || '사용자'} sub={`최근 ${WINDOW_DAYS}일 활동`} back="/admin/activity/users" />

      <Panel title="계정" right={<StatusBadge person={person} />}>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {facts.map(([k, v]) => (
            <div key={k} className="flex min-w-0 gap-3">
              <dt className="w-20 shrink-0 text-gray-600">{k}</dt>
              <dd className="min-w-0 break-all text-gray-900">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <div className="mb-4 grid grid-cols-4 gap-2 text-center">
        {[
          ['조회', views.length],
          ['질문', questions.length],
          ['로그인', logins.length],
          ['문서', documents.length],
        ].map(([k, v]) => (
          <div key={k} className="rounded-card border border-gray-200 bg-white py-2.5">
            <p className="text-lg font-bold tabular-nums text-gray-900">{v}</p>
            <p className="text-[11px] text-gray-600">{k}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`농공AI 질문 (${questions.length})`}>
          {questions.length === 0 ? (
            <Empty>질문 기록이 없습니다.</Empty>
          ) : (
            <ul className="divide-y divide-gray-100">
              {questions.map((e, i) => (
                <EventRow key={i} {...e} type="questions" hidePerson />
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="많이 본 화면">
          {screens.length === 0 ? (
            <Empty>조회 기록이 없습니다.</Empty>
          ) : (
            <ul className="divide-y divide-gray-100 text-sm">
              {screens.slice(0, 10).map((s) => (
                <li key={s.label} className="flex justify-between gap-2 py-2">
                  <span className="truncate text-gray-900">{s.label}</span>
                  <span className="tabular-nums text-gray-700">{s.count}회</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title={`최근 조회 (${views.length})`}>
        {views.length === 0 ? (
          <Empty>조회 기록이 없습니다.</Empty>
        ) : (
          <ul className="divide-y divide-gray-100">
            {views.slice(0, 100).map((e, i) => (
              <EventRow key={i} {...e} type="views" hidePerson />
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`로그인 (${logins.length})`}>
          {logins.length === 0 ? (
            <Empty>로그인 기록이 없습니다.</Empty>
          ) : (
            <ul className="divide-y divide-gray-100">
              {logins.map((e, i) => (
                <EventRow key={i} {...e} type="logins" hidePerson />
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={`올린 문서 (${documents.length})`}>
          {documents.length === 0 ? (
            <Empty>올린 문서가 없습니다.</Empty>
          ) : (
            <ul className="divide-y divide-gray-100">
              {documents.map((e, i) => (
                <EventRow key={i} {...e} type="documents" hidePerson />
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  )
}
