export default function GuidelinesLoading() {
  return (
    <div data-route-loading="" className="max-w-container mx-auto px-4 sm:px-6 py-8 space-y-8 animate-pulse">
      <div className="max-w-[720px] space-y-3">
        <div className="h-7 w-52 rounded bg-gray-200" />
        <div className="h-12 w-full rounded-btn bg-gray-200" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <div key={i} className="h-32 rounded-card border border-gray-200 bg-white" />
        ))}
      </div>
    </div>
  )
}
