export default function DashboardRouteLoading() {
  return (
    <div data-route-loading="" className="animate-pulse">
      <div className="h-[61px] bg-white border-b border-gray-200 px-4 sm:px-6 flex items-center">
        <div className="h-5 w-36 rounded bg-gray-200" />
      </div>
      <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-6 space-y-4">
        <div className="h-11 w-full rounded-btn bg-gray-200" />
        <div className="h-28 w-full rounded-card bg-white border border-gray-200" />
        <div className="h-28 w-full rounded-card bg-white border border-gray-200" />
      </div>
    </div>
  )
}
