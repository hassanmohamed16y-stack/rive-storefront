export default function ContactLoading() {
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-10 px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-64 animate-pulse rounded bg-rive-surface-2" />
        <div className="h-4 w-40 animate-pulse rounded bg-rive-surface-2" />
        <div className="h-12 w-full max-w-md animate-pulse rounded bg-rive-surface-2" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="h-28 w-full animate-pulse rounded-2xl bg-rive-surface-2" />
        <div className="h-28 w-full animate-pulse rounded-2xl bg-rive-surface-2" />
      </div>
    </main>
  );
}
