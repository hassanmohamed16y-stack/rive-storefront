"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { getBaseUrl } from "@/lib/api";
import { newViewId, pageTypeOf, referrerKind } from "@/lib/visit";
import { useConsent } from "./use-consent";

/**
 * D3: counts one anonymous page view per page change, ONLY when the owner switched the counter on and the visitor pressed "agree".
 * Sends three category words and a random page-view id to POST /api/v1/visits; no cookie, no address, no query string, no user id.
 * Errors are ignored: counting must never disturb shopping.
 */
export function VisitCounter({ enabled }: { enabled: boolean }) {
  const allowed = useConsent() === "granted" && enabled;
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => {
    if (!allowed) return;
    const isFirst = first.current;
    first.current = false;
    try {
      void fetch(`${getBaseUrl()}/visits`, {
        method: "POST",
        keepalive: true,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pageType: pageTypeOf(pathname ?? "/"),
          referrer: isFirst ? referrerKind(document.referrer, window.location.hostname) : "internal",
          viewId: newViewId(),
        }),
      }).catch(() => undefined);
    } catch {
      // never break the page
    }
  }, [allowed, pathname]);

  return null;
}
