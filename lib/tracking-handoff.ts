/**
 * F-07. The phone typed on /track must reach the order page WITHOUT being put in the URL: a URL lands in
 * browser history, Referer headers, server and proxy access logs, and analytics page-view events (the Meta
 * Pixel sends the page URL). So the phone travels in memory only, one hop, for one order number:
 *   /track  -> stashTrackingPhone(order, phone) -> router.push("/orders/<order>") -> OrderTracking reads it.
 * It is never written to localStorage / sessionStorage / cookies, and it is cleared as soon as the lookup
 * has been answered. A reload loses it (the order page then shows its phone form), which is the safe default.
 * The actual lookup is POST /orders/track with the phone in the request BODY (lib/api.ts trackOrder).
 */
let pending: { orderNumber: string; phone: string } | null = null;

export function stashTrackingPhone(orderNumber: string, phone: string): void {
  const trimmed = phone.trim();
  pending = trimmed ? { orderNumber: orderNumber.trim(), phone: trimmed } : null;
}

/** The stashed phone for exactly this order, or "" (never another order's phone). Does not clear it. */
export function peekTrackingPhone(orderNumber: string): string {
  return pending && pending.orderNumber === orderNumber.trim() ? pending.phone : "";
}

export function clearTrackingPhone(): void {
  pending = null;
}

/**
 * Old links and bookmarks may still carry "?phone=...". The value is never read; it is removed from the
 * address bar (replacing the history entry, not adding one) so it cannot be copied, shared or re-sent.
 */
export function stripPhoneFromUrl(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("phone")) return;
    url.searchParams.delete("phone");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // an unusable URL is left as it is
  }
}
