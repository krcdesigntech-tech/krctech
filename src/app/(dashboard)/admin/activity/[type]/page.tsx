export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AdminHeader, Empty, Panel, PersonLine } from '@/components/admin/AdminBits'
import { EventRow } from '@/components/admin/EventRow'
import {
  ACTIVITY_LABEL,
  WINDOW_DAYS,
  countByDetail,
  countByUser,
  formatKst,
  isActivityType,
  isKstDate,
  loadEvents,
  loadPeople,
  requireAdminPage,
  type ActivityType,
} from '@/lib/admin/activity'

const TABS: ActivityType[] = ['users', 'verified', 'views', 'questions', 'logins', 'documents']

export default async function ActivityPage({
  params,
  searchParams,
}: {
  params: { type: string }
  searchParams: { date?: string }
}) {
  await requireAdminPage()
  const type = params.type
  if (!isActivityType(type)) notFound()
  const date = isKstDate(searchParams.date) ? searchParams.date : undefined

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-5 md:p-8">
      <AdminHeader
        title={`${ACTIVITY_LABEL[type]}${date ? ` · ${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일` : ''}`}
        sub={
          type === 'users' || type === 'verified' || type === 'documents'
            ? '전체 기간'
            : date
              ? '이날 하루의 기록'
              : `최근 ${WINDOW_DAYS}일`
        }
      />

      <nav aria-label="내역 종류" className="-mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <div className="flex w-max gap-1.5">
          {TABS.map((t) => (
            <Link
              key={t}
              href={`/admin/activity/${t}${date && t !== 'users' && t !== 'verified' ? `?date=${date}` : ''}`}
              aria-current={t === type ? 'page' : undefined}
              className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-sm ${
                t === type
                  ? 'border-primary bg-primary text-white'
                  : 'border-gray-200 bg-white text-gray-800 hover:border-primary'
              }`}
            >
              {ACTIVITY_LABEL[t]}
            </Link>
          ))}
          {date && (
            <Link
              href={`/admin/activity/${type}`}
              className="whitespace-nowrap rounded-full border border-gray-300 px-3 py-1.5 text-sm text-gray-700"
            >
              날짜 해제 ✕
            </Link>
          )}
        </div>
      </nav>

      {type === 'users' || type === 'verified' ? <PeopleList verifiedOnly={type === 'verified'} /> : <EventList type={type} date={date} />}
    </div>
  )
}

async function PeopleList({ verifiedOnly }: { verifiedOnly: boolean }) {
  const people = Array.from((await loadPeople()).values())
    .filter((p) => !verifiedOnly || p.role === 'admin' || p.access_status === 'verified')
    .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))

  if (people.length === 0) return <Empty>사용자가 없습니다.</Empty>
  return (
    <Panel title={`${people.length}명`}>
      <ul className="divide-y divide-gray-100">
        {people.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
            <PersonLine person={p} userId={p.id} />
            <span className="shrink-0 text-right text-[11px] leading-tight text-gray-600">
              가입 {formatKst(p.created_at, true)}
              {p.verified_at && (
                <>
                  <br />
                  확인 {formatKst(p.verified_at, true)}
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

async function EventList({ type, date }: { type: ActivityType; date?: string }) {
  const events = await loadEvents(type, { date, limit: 500 })
  const people = await loadPeople(events.map((e) => e.userId).filter((x): x is string => !!x))
  const byUser = countByUser(events)

  if (events.length === 0) return <Empty>기록이 없습니다.</Empty>

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`사용자별 (${byUser.length}명)`}>
          <ul className="divide-y divide-gray-100">
            {byUser.map((u) => (
              <li key={u.userId} className="flex items-center justify-between gap-3 py-2.5">
                <PersonLine person={people.get(u.userId)} userId={u.userId} />
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold tabular-nums text-gray-900">{u.count}건</span>
                  <span className="block text-[11px] text-gray-600">최근 {formatKst(u.last)}</span>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
        {type === 'views' && <TopScreens events={events} />}
      </div>

      <Panel title={`전체 내역 (${events.length >= 500 ? '최근 500건' : `${events.length}건`})`}>
        <ul className="divide-y divide-gray-100">
          {events.map((e, i) => (
            <EventRow key={i} at={e.at} detail={e.detail} meta={e.meta} person={e.userId ? people.get(e.userId) : undefined} userId={e.userId} type={type} />
          ))}
        </ul>
      </Panel>
    </>
  )
}

function TopScreens({ events }: { events: Awaited<ReturnType<typeof loadEvents>> }) {
  const rows = countByDetail(events)
  const max = rows[0]?.count ?? 1
  return (
    <Panel title="많이 본 화면">
      <ul className="space-y-2">
        {rows.slice(0, 12).map((r) => (
          <li key={r.label} className="text-sm">
            <div className="mb-0.5 flex justify-between gap-2">
              <span className="truncate text-gray-900">{r.label}</span>
              <span className="tabular-nums text-gray-700">{r.count}</span>
            </div>
            <div className="h-1.5 rounded-full bg-gray-100">
              <div className="h-1.5 rounded-full bg-primary" style={{ width: `${(r.count / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
