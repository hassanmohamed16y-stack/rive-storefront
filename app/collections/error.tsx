"use client";

import { COPY } from "@/lib/copy";

export default function CollectionsError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex max-w-7xl flex-col items-center justify-center gap-4 px-4 py-20 text-center">
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-rive-border bg-rive-surface p-8 max-w-md w-full">
        <p className="text-xl font-bold text-rive-text">{COPY.emptyOrError.errorLoading}</p>
        <p className="text-sm text-rive-text-soft">{"عفواً، نتعذر عن تحميل التشكيلات في الوقت الحالي."}</p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-8 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-dark"
        >
          {COPY.emptyOrError.retry}
        </button>
      </div>
    </main>
  );
}
