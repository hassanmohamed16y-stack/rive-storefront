export default function ShopLoading() {
  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-8 px-4 sm:px-6 lg:px-8 py-8">
      {/* Title & subtitle skeleton */}
      <div className="flex flex-col gap-2 border-b border-rive-border pb-4">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-rive-surface-2" />
        <div className="h-4 w-32 animate-pulse rounded-lg bg-rive-surface-2" />
      </div>

      {/* Category pills skeleton */}
      <div className="flex items-center gap-2 overflow-hidden pb-2">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="h-10 w-24 shrink-0 animate-pulse rounded-full bg-rive-surface-2" />
        ))}
      </div>

      {/* Search & filter bar skeleton */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="h-11 flex-1 animate-pulse rounded-xl bg-rive-surface-2" />
        <div className="flex gap-2">
          <div className="h-11 w-24 animate-pulse rounded-xl bg-rive-surface-2" />
          <div className="h-11 w-32 animate-pulse rounded-xl bg-rive-surface-2" />
        </div>
      </div>

      {/* Product grid skeleton */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 12 }).map((_, index) => (
          <div
            key={index}
            className="flex flex-col rounded-lg border border-rive-border bg-rive-surface overflow-hidden"
          >
            <div className="aspect-[4/5] w-full animate-pulse bg-rive-surface-2" />
            <div className="p-3.5 flex flex-col gap-2">
              <div className="h-3 w-16 animate-pulse rounded bg-rive-surface-2" />
              <div className="h-4 w-3/4 animate-pulse rounded bg-rive-surface-2" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-rive-surface-2 mt-2" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
