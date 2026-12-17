// A2: guest session ids are HMAC-signed when GUEST_SESSION_SECRET is set (anti fixation / planting). Node env, no network.
import { describe, expect, it, vi } from "vitest";
import { GUEST_REQUESTED_WITH, handleGuestRequest } from "@/lib/guest-proxy";
import { GuestRateLimiter } from "@/lib/guest-rate-limit";
import {
  guestSecretMissing,
  guestSessionCookieName,
  isValidSessionId,
  newSessionId,
  sessionSecretOf,
} from "@/lib/guest-session";

const SECRET = "s".repeat(40);
const OTHER = "t".repeat(40);
const ORIGIN = "https://riveeg.com";
const NOW = Date.UTC(2026, 11, 15);

function deps(secret?: string) {
  const calls: Request[] = [];
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push(new Request(String(url), init));
    return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
  });
  return {
    calls,
    deps: {
      backendBase: () => "https://api.internal/api/v1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      production: false,
      siteUrl: ORIGIN,
      rateLimiter: new GuestRateLimiter(),
      sessionSecret: secret,
      now: () => NOW,
    },
  };
}
const req = (method: string, path: string, cookie?: string) =>
  new Request(`${ORIGIN}/api/guest/${path}`, {
    method,
    headers: {
      origin: ORIGIN,
      "x-requested-with": GUEST_REQUESTED_WITH,
      "x-forwarded-for": "203.0.113.7",
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: method === "POST" ? "{}" : undefined,
  });

describe("A2 signed guest session ids", () => {
  it("HM-1 with a secret a new id is <43 random>.<43 mac> and verifies; without a secret it stays the plain 43 characters", () => {
    const signed = newSessionId(SECRET);
    expect(signed).toMatch(/^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/);
    expect(isValidSessionId(signed, SECRET)).toBe(true);
    expect(newSessionId()).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isValidSessionId(newSessionId(), null, false)).toBe(true);
  });

  it("HM-2 a forged, edited, truncated or other-secret id is refused", () => {
    const signed = newSessionId(SECRET);
    const [raw, mac] = signed.split(".");
    const flipped = `${raw}.${mac.slice(0, -1)}${mac.endsWith("A") ? "B" : "A"}`;
    for (const bad of [
      flipped,
      `${"x".repeat(43)}.${mac}`,
      `${raw}.`,
      `${raw}.${mac}.x`,
      `.${mac}`,
      "",
      signed.slice(0, 60),
    ])
      expect(isValidSessionId(bad, SECRET)).toBe(false);
    expect(isValidSessionId(signed, OTHER)).toBe(false);
    expect(isValidSessionId(null, SECRET)).toBe(false);
    expect(isValidSessionId(undefined, SECRET)).toBe(false);
  });

  it("HM-3 once a secret is set an unsigned id is refused, in any mode", () => {
    const plain = newSessionId();
    expect(isValidSessionId(plain, SECRET, false)).toBe(false);
    expect(isValidSessionId(plain, SECRET, true)).toBe(false);
  });

  it("HM-4 a short or missing secret means unsigned mode (never a weak key)", () => {
    expect(sessionSecretOf("short")).toBeNull();
    expect(sessionSecretOf(undefined)).toBeNull();
    expect(sessionSecretOf(SECRET)).toBe(SECRET);
  });

  it("HM-5 the gateway ignores a planted unsigned-looking or forged cookie, issues a signed one and sends the backend only the raw part", async () => {
    const name = guestSessionCookieName(false);
    const forged = `${"A".repeat(43)}.${"B".repeat(43)}`;
    const d = deps(SECRET);
    const res = await handleGuestRequest(req("POST", "session/ensure", `${name}=${forged}`), d.deps);
    expect(res.status).toBe(200);
    const set = res.headers.get("set-cookie") ?? "";
    const fresh = new RegExp(`${name}=([^;]*)`).exec(set)?.[1] ?? "";
    expect(fresh).not.toBe(forged);
    expect(isValidSessionId(fresh, SECRET)).toBe(true);

    const d2 = deps(SECRET);
    const ok = await handleGuestRequest(req("GET", "session/orders", `${name}=${fresh}`), d2.deps);
    expect(ok.status).toBeLessThan(500);
    const sent = d2.calls.map((c) => c.headers.get("x-guest-session")).filter(Boolean);
    for (const s of sent) expect(s).toBe(fresh.split(".")[0]);
  });

  it("HM-6 without a secret an unsigned id works in development only", () => {
    const plain = newSessionId();
    expect(isValidSessionId(plain, null, false)).toBe(true);
    expect(isValidSessionId(plain, null, true)).toBe(false);
    expect(guestSecretMissing(null, true)).toBe(true);
    expect(guestSecretMissing(null, false)).toBe(false);
    expect(guestSecretMissing(SECRET, true)).toBe(false);
  });

  it("HM-7 production without a secret: every guest route refuses with 503 and calls nothing", async () => {
    const d = deps(undefined);
    const res = await handleGuestRequest(
      new Request(`${ORIGIN}/api/guest/session/ensure`, {
        method: "POST",
        headers: {
          origin: ORIGIN,
          "x-requested-with": GUEST_REQUESTED_WITH,
          "x-forwarded-for": "203.0.113.7",
          "content-type": "application/json",
        },
        body: "{}",
      }),
      { ...d.deps, production: true },
    );
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("GUEST_SECRET_MISSING");
    expect(d.calls).toHaveLength(0);
  });
});
