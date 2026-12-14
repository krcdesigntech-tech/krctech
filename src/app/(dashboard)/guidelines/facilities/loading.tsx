export default function FacilitiesLoading() {
  return (
    <div data-route-loading="" className="max-w-container mx-auto px-4 sm:px-6 py-6 space-y-4 animate-pulse">
      <div className="h-7 w-32 rounded bg-gray-200" />
      <div className="flex gap-2 overflow-hidden">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-8 w-24 shrink-0 rounded-full bg-gray-200" />
        ))}
      </div>
      <div className="h-10 w-full rounded-btn bg-gray-200" />
      <div className="h-96 rounded-card border border-gray-200 bg-white" />
    </div>
  )
}
