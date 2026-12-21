export default function SectionLoading() {
  return (
    <div data-route-loading="" className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 animate-pulse">
      <div className="grid gap-5 xl:gap-6 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[220px_minmax(0,1fr)_360px] 2xl:grid-cols-[240px_minmax(0,1fr)_400px]">
        <div className="hidden xl:block space-y-2">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-7 rounded bg-gray-200" />
          ))}
        </div>
        <div className="space-y-4">
          <div className="h-4 w-44 rounded bg-gray-200" />
          <div className="h-8 w-3/4 rounded bg-gray-200" />
          <div className="space-y-2.5 pt-2">
            <div className="h-4 w-full rounded bg-gray-200" />
            <div className="h-4 w-5/6 rounded bg-gray-200" />
            <div className="h-4 w-4/6 rounded bg-gray-200" />
            <div className="h-32 w-full rounded-card bg-white border border-gray-200" />
          </div>
        </div>
        <div className="hidden lg:block h-[520px] rounded-card border border-gray-200 bg-white" />
      </div>
    </div>
  )
}
