import { Search } from 'lucide-react'

/** 실무요령 검색창 (GET 폼 — 자바스크립트 없이도 동작) */
export function GuidelineSearchForm({
  q = '',
  volumeId,
  autoFocus = false,
  size = 'md',
}: {
  q?: string
  volumeId?: number
  autoFocus?: boolean
  size?: 'md' | 'lg'
}) {
  return (
    <form action="/guidelines/search" method="get" role="search" className="w-full">
      <label htmlFor="guide-q" className="sr-only">
        실무요령 검색
      </label>
      <div
        className={
          'flex items-center gap-2 rounded-card border border-gray-300 bg-white shadow-card focus-within:border-primary-600 focus-within:ring-2 focus-within:ring-primary/25 ' +
          (size === 'lg' ? 'px-4 h-14' : 'px-3 h-11')
        }
      >
        <Search size={size === 'lg' ? 20 : 17} className="text-gray-500 shrink-0" aria-hidden="true" />
        <input
          id="guide-q"
          name="q"
          type="search"
          defaultValue={q}
          autoFocus={autoFocus}
          placeholder="낱말, 절 번호(4.2.1), 시설 이름(용천 저수지)"
          className="flex-1 min-w-0 bg-transparent text-base text-gray-900 placeholder:text-gray-500 focus:outline-none"
        />
        {volumeId ? <input type="hidden" name="vol" value={volumeId} /> : null}
        <button
          type="submit"
          className="shrink-0 h-8 px-3 rounded-btn bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700"
        >
          찾기
        </button>
      </div>
    </form>
  )
}
