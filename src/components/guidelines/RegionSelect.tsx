'use client'

import { useRouter } from 'next/navigation'

/** 시도 → 시군구 고르기. 고르면 바로 주소가 바뀐다(시도를 바꾸면 시군구는 비운다) */
export function RegionSelect({
  basePath,
  params,
  regions,
}: {
  basePath: string
  params: Record<string, string>
  regions: Array<[string, string[]]>
}) {
  const router = useRouter()
  const go = (next: Record<string, string>) => {
    const merged = { ...params, ...next }
    const qs = new URLSearchParams(Object.entries(merged).filter(([, v]) => v))
    router.push(`${basePath}?${qs}`)
  }
  const sggs = regions.find(([s]) => s === params.sido)?.[1] ?? []
  const cls =
    'h-10 rounded-btn border border-gray-300 bg-white px-2.5 text-sm text-gray-900 focus:border-primary-600 focus:outline-none'
  return (
    <div className="flex gap-2">
      <label className="sr-only" htmlFor="sido">시·도</label>
      <select id="sido" className={cls} value={params.sido ?? ''} onChange={(e) => go({ sido: e.target.value, sgg: '', page: '' })}>
        <option value="">시·도 전체</option>
        {regions.map(([s]) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>
      <label className="sr-only" htmlFor="sgg">시·군·구</label>
      <select
        id="sgg"
        className={cls}
        value={params.sgg ?? ''}
        disabled={!params.sido}
        onChange={(e) => go({ sgg: e.target.value, page: '' })}
      >
        <option value="">시·군·구 전체</option>
        {sggs.map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>
    </div>
  )
}
