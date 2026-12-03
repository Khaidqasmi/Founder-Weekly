export default function Loading() {
  return (
    <div role="status" aria-label="Loading page" className="min-h-[75vh] bg-[#f5f3fb] px-4 py-8 sm:px-8">
      <span className="sr-only">Loading page…</span>
      <div aria-hidden="true" className="mx-auto max-w-7xl space-y-6 motion-safe:animate-pulse">
        <div className="h-8 w-48 rounded-full bg-[#e8e3f8]" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-28 rounded-3xl border border-[#eeeaf9] bg-white" />)}
        </div>
        <div className="h-72 rounded-3xl border border-[#eeeaf9] bg-white" />
      </div>
    </div>
  )
}
