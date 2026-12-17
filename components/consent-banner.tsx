"use client";

import Link from "next/link";
import { writeConsent } from "@/lib/consent";
import { validPixelId } from "@/lib/pixel";
import { COPY } from "@/lib/copy";
import { useConsent } from "./use-consent";

/**
 * Asks once whether tracking may start. Shown only when the store has a Pixel ID (ads) or the anonymous visit counter is switched on
 * (VISIT_COUNTER_ENABLED); the text names exactly what is on.
 */
export function ConsentBanner({ pixelId, analytics = false }: { pixelId?: string | null; analytics?: boolean }) {
  const choice = useConsent();
  const ads = validPixelId(pixelId) !== null;
  if ((!ads && !analytics) || choice !== "unset") return null;
  const text = [ads ? COPY.consent.text : "", analytics ? COPY.consent.textStats : ""].filter(Boolean).join(" ");

  return (
    <div
      role="region"
      aria-label={COPY.consent.label}
      className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-50 px-3 lg:bottom-4"
    >
      <div className="mx-auto flex max-w-xl flex-col gap-3 rounded-lg border border-rive-border bg-white p-4 text-sm text-rive-text shadow-lg">
        <p>
          {text}{" "}
          <Link href="/pages/privacy" className="underline">
            {COPY.consent.policyLink}
          </Link>
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => writeConsent("granted")}
            className="min-h-11 flex-1 rounded-md bg-black px-4 text-white"
          >
            {COPY.consent.accept}
          </button>
          <button
            type="button"
            onClick={() => writeConsent("denied")}
            className="min-h-11 flex-1 rounded-md border border-rive-border px-4"
          >
            {COPY.consent.decline}
          </button>
        </div>
      </div>
    </div>
  );
}
