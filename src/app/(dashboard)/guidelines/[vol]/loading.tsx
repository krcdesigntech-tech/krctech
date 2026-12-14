export default function VolumeLoading() {
  return (
    <div data-route-loading="" className="max-w-container mx-auto px-4 sm:px-6 py-6 space-y-5 animate-pulse">
      <div className="flex gap-2 overflow-hidden">
        {[1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="h-8 w-24 shrink-0 rounded-full bg-gray-200" />
        ))}
      </div>
      <div className="h-7 w-48 rounded bg-gray-200" />
      <div className="space-y-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-card border border-gray-200 bg-white" />
        ))}
      </div>
    </div>
  )
}
