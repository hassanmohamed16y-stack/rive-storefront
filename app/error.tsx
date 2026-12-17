"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, RotateCcw, Home } from "lucide-react";
import { COPY } from "@/lib/copy";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-6 px-4 py-16 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
        <AlertCircle className="h-8 w-8" />
      </div>

      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-bold text-rive-text">{COPY.errorPage.title}</h1>
        <p className="text-sm text-rive-text-soft">{COPY.errorPage.description}</p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 w-full max-w-xs">
        <button
          type="button"
          onClick={reset}
          className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-6 py-2.5 text-xs font-bold text-white transition-colors hover:bg-primary-dark"
        >
          <RotateCcw className="h-4 w-4" />
          <span>{COPY.errorPage.retry}</span>
        </button>

        <Link
          href="/"
          className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-rive-border bg-rive-surface px-6 py-2.5 text-xs font-bold text-rive-text transition-colors hover:bg-rive-surface-2"
        >
          <Home className="h-4 w-4" />
          <span>{COPY.errorPage.goHome}</span>
        </Link>
      </div>
    </main>
  );
}
