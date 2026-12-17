"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { clearUtm, captureUtm } from "@/lib/utm";
import { useConsent } from "./use-consent";

/**
 * Saves ad campaign tags (utm_*) from the landing URL, but only after the visitor pressed "agree": the tags are kept in the
 * browser for 30 days, which is tracking. Without consent nothing is stored; a refusal also removes anything saved earlier.
 * Renders nothing.
 */
export function UtmCapture() {
  const pathname = usePathname();
  const consent = useConsent();
  useEffect(() => {
    if (consent === "granted") captureUtm(window.location.search);
    else if (consent === "denied") clearUtm();
  }, [pathname, consent]);
  return null;
}
