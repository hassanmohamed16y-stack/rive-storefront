import { getOrderProgress, PROGRESS_STEPS } from "@/lib/order-progress";

/** Step-by-step progress of an order (or a clear stopped state). */
export function OrderProgress({ status }: { status: string | null | undefined }) {
  const progress = getOrderProgress(status);
  if (!progress) return null;

  if (progress.kind === "stopped") {
    return (
      <div
        data-testid="order-progress-stopped"
        className="rounded-2xl border border-rive-border bg-rive-surface p-4 text-center text-sm font-bold text-rive-text shadow-xs"
      >
        {progress.label}
      </div>
    );
  }

  return (
    <ol
      data-testid="order-progress"
      aria-label="مراحل الطلب"
      className="flex flex-col gap-3 rounded-2xl border border-rive-border bg-rive-surface p-5 shadow-xs"
    >
      {PROGRESS_STEPS.map((step, index) => {
        const done = index < progress.current;
        const active = index === progress.current;
        return (
          <li
            key={step.key}
            aria-current={active ? "step" : undefined}
            className={`flex items-center gap-3 text-sm ${
              done || active ? "font-bold text-rive-text" : "text-rive-text-soft"
            }`}
          >
            <span
              aria-hidden="true"
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs ${
                done
                  ? "border-primary bg-primary text-white"
                  : active
                    ? "border-primary text-primary"
                    : "border-rive-border"
              }`}
            >
              {done ? "✓" : index + 1}
            </span>
            {step.label}
          </li>
        );
      })}
    </ol>
  );
}
