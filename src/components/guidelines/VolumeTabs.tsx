import Link from 'next/link'
import { clsx } from 'clsx'
import type { GuidelineVolume } from '@/lib/guidelines/types'

/** 편 고르기 (목차·표 모음·검색 필터 공용). hrefOf 가 null 을 받으면 '전체' */
export function VolumeTabs({
  volumes,
  current,
  hrefOf,
  withAll = false,
}: {
  volumes: GuidelineVolume[]
  current: number | null
  hrefOf: (id: number | null) => string
  withAll?: boolean
}) {
  const item = (id: number | null, label: string) => (
    <li key={id ?? 'all'} className="shrink-0">
      <Link
        href={hrefOf(id)}
        prefetch={true}
        aria-current={current === id ? 'page' : undefined}
        className={clsx(
          'inline-block text-sm px-3 py-1.5 rounded-full border transition-colors',
          current === id
            ? 'border-primary-600 bg-primary-light text-primary-700 font-semibold'
            : 'border-gray-300 bg-white text-gray-700 hover:border-primary-600'
        )}
      >
        {label}
      </Link>
    </li>
  )
  return (
    <ul className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
      {withAll && item(null, '전체')}
      {volumes.map((v) => item(v.id, `${v.id}편 ${v.name}`))}
    </ul>
  )
}
