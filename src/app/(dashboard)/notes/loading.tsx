export default function NotesLoading() {
  return (
    <div data-route-loading="" className="animate-pulse">
      <div className="h-[61px] bg-white border-b border-gray-200 px-4 sm:px-6 flex items-center">
        <div className="h-5 w-32 rounded bg-gray-200" />
      </div>
      <div className="bg-white border-b border-gray-200 px-4 sm:px-6">
        <div className="max-w-[880px] mx-auto flex gap-6 py-3.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-5 w-20 rounded bg-gray-200" />
          ))}
        </div>
      </div>
      <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-6 space-y-4">
        <div className="h-11 w-full rounded-btn bg-gray-200" />
        <div className="h-[74px] rounded-card border border-gray-200 bg-white" />
        <div className="space-y-2.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-[52px] rounded-card border border-gray-200 bg-white" />
          ))}
        </div>
      </div>
    </div>
  )
}
