import { PersonLine } from '@/components/admin/AdminBits'
import { formatKst, type ActivityType, type Person } from '@/lib/admin/activity'

export function EventRow({
  at,
  detail,
  meta,
  person,
  userId,
  type,
  hidePerson = false,
}: {
  at: string
  detail: string
  meta?: string
  person?: Person
  userId: string | null
  type: ActivityType
  hidePerson?: boolean
}) {
  return (
    <li className="py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className={`text-sm text-gray-900 ${type === 'questions' ? 'line-clamp-3' : 'truncate'}`}>{detail || '-'}</p>
          {meta && <p className="truncate text-[11px] text-gray-600">{meta}</p>}
        </div>
        <time dateTime={at} className="shrink-0 text-[11px] tabular-nums text-gray-600">
          {formatKst(at)}
        </time>
      </div>
      {!hidePerson && (
        <div className="mt-1 text-sm">
          <PersonLine person={person} userId={userId} />
        </div>
      )}
    </li>
  )
}
