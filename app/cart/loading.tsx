export default function CartLoading() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
      <div className="h-8 w-40 animate-pulse rounded-lg bg-rive-surface-2" />
      <div className="flex flex-col gap-4">
        <div className="h-28 w-full animate-pulse rounded-2xl bg-rive-surface-2" />
        <div className="h-28 w-full animate-pulse rounded-2xl bg-rive-surface-2" />
        <div className="h-32 w-full animate-pulse rounded-2xl bg-rive-surface-2" />
      </div>
    </main>
  );
}
