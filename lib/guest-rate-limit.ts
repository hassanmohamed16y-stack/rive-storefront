/**
 * Rate limits of the guest gateway (/api/guest/*), per visitor address and per kind of request, enforced inside the storefront server.
 * Why here and not only in Caddy: the stock Caddy image has no rate-limit directive (it needs a custom build with a plugin), so this is
 * the limit that exists in every deployment; a proxy-level limit can be added on top (docs/GUEST_ACCESS.md).
 *
 * Fixed windows in memory: exact for one storefront process (the current deployment); with several processes each one counts on its own,
 * so the effective limit is multiplied by the number of processes (the backend's own per-visitor throttling still applies behind it).
 * Memory is bounded: expired windows are dropped, and above MAX_KEYS the oldest windows go first.
 */
export type GuestRouteClass = "import" | "create" | "mutate" | "read" | "probe";

export const GUEST_LIMITS: Record<GuestRouteClass, { limit: number; windowMs: number }> = {
  import: { limit: 5, windowMs: 10 * 60_000 }, // moving old tokens: a handful per browser, ever
  create: { limit: 10, windowMs: 60_000 }, // placing orders (same as the backend's own limit)
  mutate: { limit: 10, windowMs: 60_000 }, // cancel, payment session, transfer proof, forget
  read: { limit: 30, windowMs: 60_000 }, // viewing / tracking an order this browser placed
  probe: { limit: 60, windowMs: 60_000 }, // "does this browser hold access?" (cookie only, no backend call)
};
const MAX_KEYS = 20_000;

export class GuestRateLimiter {
  private readonly windows = new Map<string, { start: number; count: number; windowMs: number }>();

  /** Counts one request. ok=false: over the limit; retryAfterSec says when the window ends. */
  hit(ip: string, kind: GuestRouteClass, now: number = Date.now()): { ok: boolean; retryAfterSec: number } {
    const { limit, windowMs } = GUEST_LIMITS[kind];
    const key = `${kind}|${ip}`;
    let w = this.windows.get(key);
    if (!w || now - w.start >= w.windowMs) {
      if (!w && this.windows.size >= MAX_KEYS) this.prune(now);
      w = { start: now, count: 0, windowMs };
      this.windows.delete(key); // re-insert so insertion order = age
      this.windows.set(key, w);
    }
    w.count++;
    return w.count <= limit
      ? { ok: true, retryAfterSec: 0 }
      : { ok: false, retryAfterSec: Math.max(1, Math.ceil((w.start + w.windowMs - now) / 1000)) };
  }

  private prune(now: number): void {
    for (const [k, w] of this.windows) if (now - w.start >= w.windowMs) this.windows.delete(k);
    // still full (an address flood): drop the oldest tenth; a dropped window only means that address starts a fresh one
    if (this.windows.size >= MAX_KEYS) {
      let drop = Math.ceil(MAX_KEYS / 10);
      for (const k of this.windows.keys()) {
        if (drop-- <= 0) break;
        this.windows.delete(k);
      }
    }
  }

  get size(): number {
    return this.windows.size;
  }
}

export const defaultGuestRateLimiter = new GuestRateLimiter();
