import Link from 'next/link'
import { Users, UserCheck, FileText, MessageSquare, Eye, LogIn, ListChecks, ChevronRight } from 'lucide-react'
import { GuidelineSyncCard } from '@/components/admin/GuidelineSyncCard'
import { Panel } from '@/components/admin/AdminBits'
import type { ActivityType, DailyRow, Overview } from '@/lib/admin/activity'

export type SyncState = { source: string; version: string | null; synced_at: string; stats: Record<string, unknown> }

export function AdminOverview({ o, sync }: { o: Overview; sync: SyncState[] }) {
  const recentDays = o.daily.slice(-14)

  const cards: Array<{ type: ActivityType; label: string; value: number; sub: string; icon: React.ReactNode }> = [
    {
      type: 'users',
      label: '전체 사용자',
      value: o.totalUsers,
      sub: `신규 ${o.newUsers}명 · 확인 전 ${o.pendingUsers}명`,
      icon: <Users size={18} />,
    },
    {
      type: 'verified',
      label: '본인확인 직원',
      value: o.verifiedUsers,
      sub: '회사 메일 인증 완료',
      icon: <UserCheck size={18} />,
    },
    {
      type: 'views',
      label: '30일 페이지 조회',
      value: o.views,
      sub: `${o.viewers}명이 방문`,
      icon: <Eye size={18} />,
    },
    {
      type: 'logins',
      label: '30일 로그인',
      value: o.logins,
      sub: '구글 로그인 횟수',
      icon: <LogIn size={18} />,
    },
    {
      type: 'questions',
      label: '30일 농공AI 질문',
      value: o.questions,
      sub: `${o.askers}명이 질문`,
      icon: <MessageSquare size={18} />,
    },
    {
      type: 'documents',
      label: '올린 문서',
      value: o.totalDocuments,
      sub: '전체 기간',
      icon: <FileText size={18} />,
    },
  ]

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-5 md:p-8">
      <div className="mb-5 md:mb-8">
        <h1 className="text-xl font-bold text-gray-900 md:text-2xl">관리자 패널</h1>
        <p className="mt-1 text-sm text-gray-600">최근 30일 이용 현황 · 숫자를 누르면 누가 무엇을 했는지 볼 수 있습니다</p>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2.5 md:mb-6 md:gap-4 lg:grid-cols-3">
        {cards.map((c) => (
          <Link
            key={c.type}
            href={`/admin/activity/${c.type}`}
            className="group min-w-0 rounded-card border border-gray-200 bg-white p-3.5 transition-colors hover:border-primary md:p-5"
          >
            <div className="mb-2 flex items-center justify-between gap-2 text-gray-600">
              <span className="truncate text-xs md:text-sm">{c.label}</span>
              <span className="shrink-0 text-primary">{c.icon}</span>
            </div>
            <p className="flex items-center gap-1 text-2xl font-bold tabular-nums text-gray-900">
              {c.value.toLocaleString()}
              <ChevronRight size={16} className="text-gray-400 group-hover:text-primary" aria-hidden="true" />
            </p>
            <p className="mt-0.5 truncate text-[11px] text-gray-600 md:text-xs">{c.sub}</p>
          </Link>
        ))}
      </div>

      <Panel title="일별 페이지 조회 (최근 14일)">
        <BarChart days={recentDays} valueKey="views" type="views" color="bg-primary" />
      </Panel>
      <Panel title="일별 농공AI 질문 (최근 14일)">
        <BarChart days={recentDays} valueKey="questions" type="questions" color="bg-sky-500" />
      </Panel>
      <Panel title="일별 로그인 (최근 14일)">
        <BarChart days={recentDays} valueKey="logins" type="logins" color="bg-green-500" />
      </Panel>

      <GuidelineSyncCard states={sync} />

      <Panel title="관리 메뉴">
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/users"
            className="inline-flex items-center gap-2 rounded-btn bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-600"
          >
            <Users size={16} aria-hidden="true" />
            사용자 관리
          </Link>
          <Link
            href="/admin/permit-rules"
            className="inline-flex items-center gap-2 rounded-btn border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
          >
            <ListChecks size={16} aria-hidden="true" />
            인허가 규칙
          </Link>
        </div>
      </Panel>
    </div>
  )
}

/** 막대를 누르면 그날의 상세 내역으로 */
function BarChart({
  days,
  valueKey,
  type,
  color,
}: {
  days: DailyRow[]
  valueKey: 'views' | 'logins' | 'questions'
  type: ActivityType
  color: string
}) {
  const max = Math.max(...days.map((d) => d[valueKey]), 1)
  const total = days.reduce((s, d) => s + d[valueKey], 0)
  if (total === 0) return <p className="py-6 text-center text-sm text-gray-600">최근 14일 동안 기록이 없습니다.</p>
  return (
    <div className="flex h-36 items-end gap-[3px] md:gap-1.5">
      {days.map((d, i) => {
        const val = d[valueKey]
        const height = Math.round((val / max) * 100)
        const [, m, day] = d.date.split('-')
        const showMonth = i === 0 || day === '01'
        return (
          <Link
            key={d.date}
            href={`/admin/activity/${type}?date=${d.date}`}
            aria-label={`${Number(m)}월 ${Number(day)}일 ${val}건`}
            className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
          >
            <span className="text-[10px] tabular-nums text-gray-700 md:text-xs">{val > 0 ? val : ''}</span>
            <span className="flex w-full flex-1 items-end">
              <span
                className={`block w-full rounded-sm ${color} group-hover:opacity-80`}
                style={{ height: `${val > 0 ? Math.max(height, 4) : 0}%` }}
              />
            </span>
            <span className="w-full truncate text-center text-[10px] tabular-nums text-gray-600 md:text-xs">
              {showMonth ? <span className="hidden md:inline">{Number(m)}/</span> : null}
              {Number(day)}
            </span>
          </Link>
        )
      })}
    </div>
  )
}
