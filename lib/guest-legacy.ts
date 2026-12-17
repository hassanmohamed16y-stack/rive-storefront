import { importLegacyGuestTokens } from "@/lib/api";
import { clearLegacyStoredOrders, loadLegacyStoredOrders, saveLegacyStoredOrders } from "@/lib/orders-storage";

/**
 * F-06: sessions that already exist keep working. An older build stored each guest order's access token in localStorage.
 * Once per browser, those tokens are sent to the storefront's own gateway, which keeps only the ones the backend accepts and
 * puts them in the HttpOnly cookie. Each token is removed from localStorage only when its own verdict is SETTLED (imported, or rejected for
 * good); a token whose verdict is "deferred" (rate limit, server error, timeout) stays and is retried on the next page load. If the request fails
 * (offline) everything stays. After this runs, no token is left in browser storage.
 * (Until a browser has run this once, its old tokens were still readable by scripts, as before; that window closes at the first visit
 * after the release.)
 */
export async function migrateLegacyGuestTokens(): Promise<"nothing" | "migrated" | "partial" | "retry-later"> {
  const legacy = loadLegacyStoredOrders();
  if (legacy.length === 0) {
    clearLegacyStoredOrders(); // empty or unusable content: leave nothing behind
    return "nothing";
  }
  let results: Awaited<ReturnType<typeof importLegacyGuestTokens>>;
  try {
    results = await importLegacyGuestTokens(
      legacy.map((o) => ({ orderNumber: o.orderNumber, token: o.guestAccessToken })),
    );
  } catch {
    return "retry-later"; // nothing was decided: every token stays where it is
  }
  // Only a SETTLED verdict removes a token from this browser. An answer that does not cover an entry leaves that entry in place.
  const settled = new Set(results.filter((r) => r.status !== "deferred").map((r) => r.orderNumber));
  const keep = legacy.filter((o) => !settled.has(o.orderNumber));
  if (keep.length === 0) {
    clearLegacyStoredOrders();
    return "migrated";
  }
  saveLegacyStoredOrders(keep); // the unsettled ones, to be retried on the next visit (the import is idempotent)
  return "partial";
}
