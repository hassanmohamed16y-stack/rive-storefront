"use client";

import { COPY } from "@/lib/copy";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ reset }: GlobalErrorProps) {
  return (
    <html lang="ar" dir="rtl">
      <body className="flex min-h-screen items-center justify-center bg-rive-bg p-4 font-body text-rive-text">
        <div className="flex max-w-md flex-col items-center justify-center rounded-2xl border border-rive-border bg-rive-surface p-8 text-center shadow-sm">
          <h2 className="text-xl font-bold text-primary sm:text-2xl">{COPY.emptyOrError.errorLoading}</h2>
          <p className="mt-2 text-sm text-rive-text-soft">حدث خطأ غير متوقع أثناء تحميل هذه الصفحة.</p>
          <button
            type="button"
            onClick={reset}
            className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-primary px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-primary-dark"
          >
            {COPY.emptyOrError.retry}
          </button>
        </div>
      </body>
    </html>
  );
}
