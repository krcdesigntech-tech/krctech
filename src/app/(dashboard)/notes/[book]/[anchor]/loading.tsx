export default function NoteLectureLoading() {
  return (
    <div data-route-loading="" className="animate-pulse">
      <div className="h-[61px] bg-white border-b border-gray-200 px-4 sm:px-6 flex items-center">
        <div className="h-5 w-32 rounded bg-gray-200" />
      </div>
      <div className="h-12 bg-white border-b border-gray-200 px-4 sm:px-6 flex items-center gap-3">
        <div className="h-7 w-16 rounded-btn bg-gray-200" />
        <div className="h-4 w-48 rounded bg-gray-200" />
      </div>
      <div className="max-w-[820px] mx-auto px-4 sm:px-6 py-6">
        <div className="rounded-card border border-gray-200 bg-white p-6 space-y-4">
          <div className="h-4 w-16 rounded bg-gray-200" />
          <div className="h-7 w-3/4 rounded bg-gray-200" />
          <div className="h-12 w-full rounded-btn bg-gray-100" />
          <div className="pt-4 space-y-3">
            <div className="h-4 w-full rounded bg-gray-200" />
            <div className="h-4 w-5/6 rounded bg-gray-200" />
            <div className="h-4 w-4/6 rounded bg-gray-200" />
          </div>
        </div>
      </div>
    </div>
  )
}
