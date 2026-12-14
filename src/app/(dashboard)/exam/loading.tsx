import { Header } from '@/components/layout/Header'

export default function Exam4Loading() {
  return (
    <div data-route-loading="">
      <Header title="3급TEST" subtitle="3급 승진시험 사전공개문제 · 간격반복 셀프 학습" />
      <div className="max-w-[1060px] mx-auto px-4 sm:px-6 py-6 space-y-5 animate-pulse">
        <div className="h-10 w-56 rounded-btn bg-gray-200/80" />
        <div className="h-44 rounded-card bg-gray-200/70" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="h-28 rounded-card bg-gray-200/60" />
          <div className="h-28 rounded-card bg-gray-200/60" />
          <div className="h-28 rounded-card bg-gray-200/60" />
          <div className="h-28 rounded-card bg-gray-200/60" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-32 rounded-card bg-gray-200/60" />
          ))}
        </div>
      </div>
    </div>
  )
}
