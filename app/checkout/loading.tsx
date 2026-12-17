export default function CheckoutLoading() {
  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="h-8 w-40 animate-pulse rounded-lg bg-rive-surface-2" />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:gap-8">
        <div className="flex flex-col gap-6 md:col-span-7 lg:col-span-8">
          <div className="h-96 w-full animate-pulse rounded-2xl bg-rive-surface-2" />
          <div className="h-40 w-full animate-pulse rounded-2xl bg-rive-surface-2" />
        </div>
        <div className="hidden md:block md:col-span-5 lg:col-span-4">
          <div className="h-64 w-full animate-pulse rounded-2xl bg-rive-surface-2" />
        </div>
      </div>
    </main>
  );
}
