"use client";

import { writeConsent } from "@/lib/consent";
import { COPY } from "@/lib/copy";

/**
 * P3-7 / S4-4: withdrawing ad consent must be as easy as giving it. Clearing the choice brings the banner back,
 * where the visitor can pick "no thanks"; Pixel events stop at once (lib/pixel.ts checks consent on every send).
 */
export function ConsentSettingsButton() {
  return (
    <button
      type="button"
      onClick={() => writeConsent("unset")}
      className="inline-flex min-h-11 items-center hover:text-white transition-colors"
    >
      {COPY.consent.reopen}
    </button>
  );
}
