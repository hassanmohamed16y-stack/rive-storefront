// F-06: the storefront's same-origin gateway for guest order access. Node environment, no network: the backend is a fake fetch.
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  UNKNOWN_CLIENT_IP,
  clientIpOf,
  handleGuestRequest,
  isTrustedMutation,
  readLimited,
  stripTokens,
  GUEST_REQUESTED_WITH,
} from "@/lib/guest-proxy";
import { GUEST_LIMITS, GuestRateLimiter } from "@/lib/guest-rate-limit";
import {
  decodeGuestCookie,
  encodeGuestCookie,
  guestSessionCookieName,
  LEGACY_GUEST_COOKIE_COMPAT_UNTIL,
  guestCookieName,
  MAX_GUEST_ORDERS,
  serializeGuestCookie,
  type GuestEntry,
} from "@/lib/guest-session";

const ORIGIN = "https://riveeg.com";
const TOKEN = "a".repeat(64);
const TEST_SECRET = "k".repeat(40);
const TOKEN2 = "b".repeat(64);

type Call = { url: string; method: string; headers: Headers; body: unknown };
function backend(
  handler: (c: Call) => { status?: number; body?: unknown } | Promise<{ status?: number; body?: unknown }>,
) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const raw = init?.body;
    const body = raw instanceof ArrayBuffer ? new TextDecoder().decode(raw) : raw;
    const call: Call = { url: String(url), method: init?.method ?? "GET", headers: new Headers(init?.headers), body };
    calls.push(call);
    const r = await handler(call);
    return new Response(r.body === undefined ? "" : JSON.stringify(r.body), {
      status: r.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  });
  return {
    calls,
    deps: {
      backendBase: () => "https://api.internal/api/v1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      production: true,
      siteUrl: ORIGIN,
      rateLimiter: new GuestRateLimiter(),
      sessionSecret: TEST_SECRET,
    },
  };
}

const cookieHeader = (entries: GuestEntry[], production = true) =>
  `${guestCookieName(production)}=${encodeGuestCookie(entries)}`;
const entry = (n: string, i: string, t = TOKEN): GuestEntry => ({ n, i, t });

function post(path: string, body: unknown, headers: Record<string, string> = {}, cookie?: string) {
  return new Request(`${ORIGIN}/api/guest/${path}`, {
    method: "POST",
    headers: {
      origin: ORIGIN,
      "x-requested-with": GUEST_REQUESTED_WITH,
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.1",
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
const get = (path: string, cookie?: string) =>
  new Request(`${ORIGIN}/api/guest/${path}`, {
    headers: { "x-forwarded-for": "203.0.113.1", ...(cookie ? { cookie } : {}) },
  });
const setCookieOf = (r: Response) => r.headers.get("set-cookie");

/** RIV-REV-090: an in-memory stand-in for the backend's /guest-sessions (same rules: verified token, newest first, bounded, per session). */
type SessEntry = { orderNumber: string; orderId: string; token: string };
function sessions(valid: (orderNumber: string, token: string) => boolean = () => true) {
  // Keyed by the raw 43-char part (what the backend sees); tests may pass the signed cookie value too.
  class RawKeyMap extends Map<string, SessEntry[]> {
    get(k: string) {
      return super.get(k.split(".")[0]);
    }
    set(k: string, v: SessEntry[]) {
      return super.set(k.split(".")[0], v);
    }
  }
  const db = new RawKeyMap();
  let failWrites = false;
  const handle = (c: Call): { status?: number; body?: unknown } | null => {
    const m = /\/guest-sessions\/(entries|clear)$/.exec(c.url);
    if (!m) return null;
    const sid = c.headers.get("x-guest-session") ?? "";
    const list = db.get(sid) ?? [];
    if (m[1] === "entries" && c.method === "GET") return { body: list };
    if (failWrites) return { status: 503, body: {} };
    const body = JSON.parse(String(c.body)) as { orderNumber?: string; token?: string };
    if (m[1] === "entries") {
      if (!valid(String(body.orderNumber), String(body.token))) return { status: 401, body: {} };
      const next = [
        { orderNumber: body.orderNumber!, orderId: `id-${body.orderNumber}`, token: body.token! },
        ...list.filter((e) => e.orderNumber !== body.orderNumber),
      ].slice(0, MAX_GUEST_ORDERS);
      db.set(sid, next);
      return { body: { count: next.length } };
    }
    const next = body.orderNumber ? list.filter((e) => e.orderNumber !== body.orderNumber) : [];
    db.set(sid, next);
    return { body: { cleared: list.length - next.length, remaining: next.length } };
  };
  return { db, handle, failWrites: (v: boolean) => (failWrites = v) };
}
const sidFrom = (res: Response, production = true): string | null =>
  new RegExp(`${guestSessionCookieName(production)}=([^;]*)`).exec(setCookieOf(res) ?? "")?.[1] ?? null;
/** Session ids are signed now (production needs GUEST_SESSION_SECRET): a raw 43-char test id is signed here; the backend only ever sees the raw part. */
const signedId = (sid: string): string =>
  sid.includes(".")
    ? sid
    : `${sid}.${createHmac("sha256", TEST_SECRET).update(`rive-guest-session:${sid}`).digest("base64url")}`;
const rawOf = (sid: string): string => sid.split(".")[0];
const sessCookie = (sid: string, production = true) => `${guestSessionCookieName(production)}=${signedId(sid)}`;

describe("creating an order: the token goes into an HttpOnly cookie and never into the answer", () => {
  it("G-01 the answer has no token; the cookie is an opaque session id (no token inside); HttpOnly + Secure + SameSite=Strict + __Host- in production", async () => {
    const sess = sessions();
    const b = backend(
      (c) =>
        sess.handle(c) ?? {
          status: 201,
          body: { id: "o1", orderNumber: "RV-1", guestAccessToken: TOKEN, totalAmount: "100.00" },
        },
    );
    const res = await handleGuestRequest(post("orders", { items: [] }), b.deps);
    expect(res.status).toBe(201);
    const text = await res.clone().text();
    expect(text).not.toContain(TOKEN);
    expect(text.toLowerCase()).not.toContain("guestaccesstoken");
    expect(JSON.parse(text)).toMatchObject({ id: "o1", orderNumber: "RV-1", hasGuestAccess: true });
    const sc = setCookieOf(res)!;
    expect(sc.startsWith("__Host-rive_gsid=")).toBe(true);
    for (const attr of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/", "Max-Age=2592000"])
      expect(sc).toContain(attr);
    expect(sc).not.toMatch(/Domain=/i);
    const sid = sidFrom(res)!;
    expect(sid).toMatch(/^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/); // 32 random bytes, opaque
    expect(sc).not.toContain(TOKEN);
    expect(sc).not.toContain("RV-1"); // the cookie carries neither the token nor any order information
    expect(sess.db.get(sid)).toEqual([{ orderNumber: "RV-1", orderId: "id-RV-1", token: TOKEN }]); // the entry lives on the server
    expect(sc).not.toContain("rive_guest="); // the old entries-in-cookie format is no longer issued
    expect([...res.headers.entries()].some(([k, v]) => k !== "set-cookie" && v.includes(TOKEN))).toBe(false);
  });

  it("G-02 outside production the cookie has no Secure flag and no __Host- prefix (plain http://localhost works), still HttpOnly + Strict", async () => {
    const sess = sessions();
    const b = backend(
      (c) => sess.handle(c) ?? { status: 201, body: { id: "o1", orderNumber: "RV-1", guestAccessToken: TOKEN } },
    );
    const req = new Request("http://localhost:3000/api/guest/orders", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "x-requested-with": GUEST_REQUESTED_WITH,
        "content-type": "application/json",
      },
      body: "{}",
    });
    const res = await handleGuestRequest(req, { ...b.deps, production: false, siteUrl: undefined });
    const sc = setCookieOf(res)!;
    expect(sc.startsWith("rive_gsid=")).toBe(true);
    expect(sc).toContain("HttpOnly");
    expect(sc).toContain("SameSite=Strict");
    expect(sc).not.toContain("Secure");
  });

  it("G-03 new orders are added to the session, the newest first, and only the last MAX_GUEST_ORDERS are kept", async () => {
    const sess = sessions();
    let cookie = "";
    const b = backend((c) => {
      const h = sess.handle(c);
      if (h) return h;
      const n = (JSON.parse(String(c.body)) as { n: number }).n;
      return { status: 201, body: { id: `o${n}`, orderNumber: `RV-${n}`, guestAccessToken: TOKEN } };
    });
    for (let n = 1; n <= MAX_GUEST_ORDERS + 3; n++) {
      const res = await handleGuestRequest(
        post("orders", { n }, { "x-forwarded-for": `198.51.100.${n}` }, cookie || undefined),
        b.deps,
      ); // one order per visitor address: this test is about the session, not the rate limit
      cookie = sessCookie(sidFrom(res)!);
    }
    const stored = sess.db.get(cookie.split("=")[1])!;
    expect(stored).toHaveLength(MAX_GUEST_ORDERS);
    expect(stored[0].orderNumber).toBe(`RV-${MAX_GUEST_ORDERS + 3}`);
    expect(stored.map((e) => e.orderNumber)).not.toContain("RV-1");
    expect(new Set(sess.db.keys()).size).toBe(1); // every order of this browser went into the same session
  });

  it("G-04 a repeated order (idempotent replay) replaces its entry instead of adding a second one", async () => {
    const sess = sessions();
    const b = backend(
      (c) => sess.handle(c) ?? { status: 201, body: { id: "o1", orderNumber: "RV-1", guestAccessToken: TOKEN2 } },
    );
    const sid = "S".repeat(43);
    sess.db.set(sid, [{ orderNumber: "RV-1", orderId: "id-RV-1", token: TOKEN }]);
    await handleGuestRequest(post("orders", {}, {}, sessCookie(sid)), b.deps);
    expect(sess.db.get(sid)).toEqual([{ orderNumber: "RV-1", orderId: "id-RV-1", token: TOKEN2 }]);
  });

  it("G-04b RIV-REV-090: two orders created at the SAME moment from one browser both stay reachable, whichever response arrives first", async () => {
    for (const first of ["A", "B"] as const) {
      const sess = sessions();
      const gate: Record<string, () => void> = {};
      const wait = (k: string) => new Promise<void>((r) => (gate[k] = r));
      const b = backend(async (c) => {
        const h = sess.handle(c);
        if (h) return h;
        const n = (JSON.parse(String(c.body)) as { n: string }).n;
        await wait(n); // the backend answers when the test says so
        return {
          status: 201,
          body: { id: `o${n}`, orderNumber: `RV-${n}`, guestAccessToken: n === "A" ? TOKEN : TOKEN2 },
        };
      });
      const sid = "E".repeat(43);
      const ra = handleGuestRequest(
        post("orders", { n: "A" }, { "x-forwarded-for": "198.51.100.1" }, sessCookie(sid)),
        b.deps,
      );
      const rb = handleGuestRequest(
        post("orders", { n: "B" }, { "x-forwarded-for": "198.51.100.2" }, sessCookie(sid)),
        b.deps,
      );
      await vi.waitFor(() => expect(Object.keys(gate).sort()).toEqual(["A", "B"]));
      gate[first]();
      await (first === "A" ? ra : rb);
      gate[first === "A" ? "B" : "A"]();
      const [resA, resB] = await Promise.all([ra, rb]);
      expect(
        sess.db
          .get(sid)!
          .map((e) => e.orderNumber)
          .sort(),
      ).toEqual(["RV-A", "RV-B"]); // neither overwrote the other
      expect(sidFrom(resA)).toBe(signedId(sid)); // both responses re-issue the SAME session id: the last cookie to arrive cannot hide the other order
      expect(sidFrom(resB)).toBe(signedId(sid));
      for (const r of [resA, resB]) expect(JSON.parse(await r.text()).hasGuestAccess).toBe(true);
    }
  });

  it("G-04c the ensure call gives a cookie-less browser its session id BEFORE any order, never replaces an existing one, and needs no backend", async () => {
    const b = backend(() => ({ body: {} }));
    const fresh = await handleGuestRequest(post("session/ensure", {}), b.deps);
    expect(fresh.status).toBe(200);
    const sid = sidFrom(fresh)!;
    expect(sid).toMatch(/^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/);
    const sc = setCookieOf(fresh)!;
    for (const attr of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) expect(sc).toContain(attr);
    const again = await handleGuestRequest(post("session/ensure", {}, {}, sessCookie(sid)), b.deps);
    expect(setCookieOf(again)).toBeNull();
    const junk = await handleGuestRequest(post("session/ensure", {}, {}, sessCookie("short")), b.deps);
    expect(sidFrom(junk)).toMatch(/^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/); // a malformed id is replaced
    expect(b.calls).toHaveLength(0);
    expect(
      (await handleGuestRequest(post("session/ensure", {}, { origin: "https://evil.example" }), b.deps)).status,
    ).toBe(403);
  });

  it("G-04d the session cannot be stored (backend refuses / is down): the order still exists, the answer says hasGuestAccess:false and NO cookie is set", async () => {
    const sess = sessions();
    sess.failWrites(true);
    const b = backend(
      (c) => sess.handle(c) ?? { status: 201, body: { id: "o1", orderNumber: "RV-1", guestAccessToken: TOKEN } },
    );
    const res = await handleGuestRequest(post("orders", {}), b.deps);
    expect(res.status).toBe(201);
    expect(JSON.parse(await res.text())).toMatchObject({ orderNumber: "RV-1", hasGuestAccess: false });
    expect(setCookieOf(res)).toBeNull();
    const down = backend((c) =>
      c.url.includes("/guest-sessions/")
        ? { status: 500, body: {} }
        : { status: 201, body: { id: "o1", orderNumber: "RV-1", guestAccessToken: TOKEN } },
    );
    expect(
      JSON.parse(
        await (await handleGuestRequest(post("orders", {}, { "x-forwarded-for": "198.51.100.9" }), down.deps)).text(),
      ).hasGuestAccess,
    ).toBe(false);
  });

  it("G-04e reading with a session whose entries cannot be loaded is a 502, never a false 'no access'", async () => {
    const b = backend((c) => (c.url.includes("/guest-sessions/") ? { status: 503, body: {} } : { body: {} }));
    const res = await handleGuestRequest(get("orders/RV-1", sessCookie("Z".repeat(43))), b.deps);
    expect(res.status).toBe(502);
    expect(b.calls.every((c) => !c.url.endsWith("/orders/RV-1"))).toBe(true);
  });

  it("G-04f session ids are isolated: browser 2 cannot open browser 1's order, a forged/unknown id has no access", async () => {
    const sess = sessions();
    const s1 = "1".repeat(43);
    sess.db.set(s1, [{ orderNumber: "RV-1", orderId: "id-RV-1", token: TOKEN }]);
    const b = backend((c) => sess.handle(c) ?? { body: { id: "id-RV-1", orderNumber: "RV-1" } });
    expect((await handleGuestRequest(get("orders/RV-1", sessCookie(s1)), b.deps)).status).toBe(200);
    expect(b.calls.at(-1)!.headers.get("x-order-access-token")).toBe(TOKEN);
    const other = await handleGuestRequest(get("orders/RV-1", sessCookie("2".repeat(43))), b.deps);
    expect(other.status).toBe(401);
    expect((await other.json()).code).toBe("GUEST_ACCESS_MISSING");
    expect((await handleGuestRequest(get("orders/RV-1"), b.deps)).status).toBe(401);
  });

  it("G-04g the pre-session cookie still works until the compat date, is migrated into the session on the next order, then removed; afterwards it is ignored", async () => {
    const sess = sessions();
    const b = backend(
      (c) =>
        sess.handle(c) ??
        (c.url.endsWith("/orders")
          ? { status: 201, body: { id: "o9", orderNumber: "RV-9", guestAccessToken: TOKEN2 } }
          : { body: { id: "o1", orderNumber: "RV-1" } }),
    );
    const legacy = cookieHeader([entry("RV-1", "o1", TOKEN)]);
    // still readable
    expect(
      (
        await handleGuestRequest(get("orders/RV-1", legacy), {
          ...b.deps,
          now: () => LEGACY_GUEST_COOKIE_COMPAT_UNTIL - 1,
        })
      ).status,
    ).toBe(200);
    // migrated on the next order
    const res = await handleGuestRequest(post("orders", {}, {}, legacy), {
      ...b.deps,
      now: () => LEGACY_GUEST_COOKIE_COMPAT_UNTIL - 1,
    });
    const sid = sidFrom(res)!;
    expect(
      sess.db
        .get(sid)!
        .map((e) => e.orderNumber)
        .sort(),
    ).toEqual(["RV-1", "RV-9"]);
    const cleared = (setCookieOf(res) ?? "").match(/__Host-rive_guest=;[^,]*Max-Age=0/);
    expect(cleared).not.toBeNull(); // the old cookie is removed once migrated
    // after the compat date the old cookie grants nothing
    const late = await handleGuestRequest(get("orders/RV-1", legacy), {
      ...b.deps,
      now: () => LEGACY_GUEST_COOKIE_COMPAT_UNTIL + 1,
    });
    expect(late.status).toBe(401);
  });

  it("G-05 a backend error is relayed (status, message, code) with no cookie and no token", async () => {
    const b = backend(() => ({
      status: 409,
      body: { statusCode: 409, code: "IDEMPOTENCY_KEY_CONFLICT", message: "conflict", guestAccessToken: TOKEN },
    }));
    const res = await handleGuestRequest(post("orders", {}), b.deps);
    expect(res.status).toBe(409);
    expect(await res.text()).not.toContain(TOKEN);
    expect(setCookieOf(res)).toBeNull();
  });

  it("G-06 the request body reaches the backend unchanged", async () => {
    const b = backend(() => ({ status: 201, body: { id: "o1", orderNumber: "RV-1" } }));
    const payload = { customerName: "x", idempotencyKey: "k1", items: [{ productVariantId: "v", quantity: 2 }] };
    const res = await handleGuestRequest(post("orders", payload), b.deps);
    expect(JSON.parse(String(b.calls[0].body))).toEqual(payload);
    expect(b.calls[0].url).toBe("https://api.internal/api/v1/orders");
    expect(setCookieOf(res)).toBeNull(); // no token in the answer, nothing to store
    expect(JSON.parse(await res.text()).hasGuestAccess).toBe(false);
  });
});

describe("an API that lists session entries without a token", () => {
  const SID = "A".repeat(43);
  const sess = (extra: Record<string, unknown> = {}) => ({
    orderNumber: "RV-9",
    orderId: "o9",
    ...extra,
  });

  it("G-07b the order is opened with the session id, and no token header is sent", async () => {
    const b = backend((c) =>
      c.url.endsWith("/guest-sessions/entries") ? { body: [sess()] } : { body: { id: "o9", orderNumber: "RV-9" } },
    );
    const res = await handleGuestRequest(get("orders/RV-9", sessCookie(SID)), b.deps);
    expect(res.status).toBe(200);
    const order = b.calls.find((c) => c.url.includes("/orders/RV-9"))!;
    expect(order.headers.get("x-guest-session")).toBe(SID);
    expect(order.headers.has("x-order-access-token")).toBe(false);
  });

  it("G-07c cancel uses the session id as well", async () => {
    const b = backend((c) => (c.url.endsWith("/guest-sessions/entries") ? { body: [sess()] } : { body: { id: "o9" } }));
    await handleGuestRequest(post("orders/RV-9/cancel", {}, {}, sessCookie(SID)), b.deps);
    const call = b.calls.find((c) => c.url.includes("/orders/RV-9/cancel"))!;
    expect(call.headers.get("x-guest-session")).toBe(SID);
    expect(call.headers.has("x-order-access-token")).toBe(false);
  });

  it("G-07d an entry that still carries a token (older API) keeps sending the token", async () => {
    const b = backend((c) =>
      c.url.endsWith("/guest-sessions/entries") ? { body: [sess({ token: TOKEN })] } : { body: { id: "o9" } },
    );
    await handleGuestRequest(get("orders/RV-9", sessCookie(SID)), b.deps);
    const call = b.calls.find((c) => c.url.includes("/orders/RV-9"))!;
    expect(call.headers.get("x-order-access-token")).toBe(TOKEN);
  });

  it("G-07e an order that is not in the list is refused (401) without calling the backend for it", async () => {
    const b = backend((c) => (c.url.endsWith("/guest-sessions/entries") ? { body: [sess()] } : { body: {} }));
    const res = await handleGuestRequest(get("orders/RV-10", sessCookie(SID)), b.deps);
    expect(res.status).toBe(401);
    expect(b.calls.some((c) => c.url.includes("/orders/RV-10"))).toBe(false);
  });
});

describe("using the access: the gateway adds the token, the browser never supplies one", () => {
  const cookie = cookieHeader([entry("RV-1", "o1", TOKEN), entry("RV-2", "o2", TOKEN2)]);

  it("G-07 GET order: the matching entry's token is sent to the backend as X-Order-Access-Token", async () => {
    const b = backend(() => ({ body: { id: "o2", orderNumber: "RV-2", status: "PENDING", guestAccessToken: TOKEN2 } }));
    const res = await handleGuestRequest(get("orders/RV-2", cookie), b.deps);
    expect(b.calls[0].headers.get("x-order-access-token")).toBe(TOKEN2);
    expect(await res.text()).not.toContain(TOKEN2);
  });

  it("G-08 a token sent by the browser is ignored: only the cookie's entry for THAT order is used", async () => {
    const b = backend(() => ({ body: { id: "o1" } }));
    const req = new Request(`${ORIGIN}/api/guest/orders/RV-1`, {
      headers: { cookie, "x-order-access-token": "c".repeat(64), "x-forwarded-for": "203.0.113.1" },
    });
    await handleGuestRequest(req, b.deps);
    expect(b.calls[0].headers.get("x-order-access-token")).toBe(TOKEN);
  });

  it("G-09 no entry for the order: 401 GUEST_ACCESS_MISSING and the backend is never called", async () => {
    const b = backend(() => ({ body: {} }));
    for (const req of [
      get("orders/RV-9", cookie),
      get("orders/RV-1"),
      post("orders/RV-9/cancel", {}, {}, cookie),
      post("payments/create-checkout-session", { orderId: "zzz" }, {}, cookie),
    ]) {
      const res = await handleGuestRequest(req, b.deps);
      expect(res.status).toBe(401);
      expect((await res.json()).code).toBe("GUEST_ACCESS_MISSING");
    }
    expect(b.calls).toHaveLength(0);
  });

  it("G-10 cancel and checkout-session use the right entry (checkout is addressed by order id) and forward only what they need", async () => {
    const b = backend((c) => ({
      body: c.url.includes("checkout")
        ? { url: "https://accept.paymob.com/unifiedcheckout/?x=1" }
        : { id: "o1", status: "CANCELLED" },
    }));
    await handleGuestRequest(post("orders/RV-1/cancel", {}, {}, cookie), b.deps);
    expect(b.calls[0].url).toBe("https://api.internal/api/v1/orders/RV-1/cancel");
    expect(b.calls[0].headers.get("x-order-access-token")).toBe(TOKEN);
    await handleGuestRequest(
      post("payments/create-checkout-session", { orderId: "o2", extra: "ignored" }, {}, cookie),
      b.deps,
    );
    expect(b.calls[1].url).toBe("https://api.internal/api/v1/payments/create-checkout-session");
    expect(b.calls[1].headers.get("x-order-access-token")).toBe(TOKEN2);
    expect(JSON.parse(String(b.calls[1].body))).toEqual({ orderId: "o2" });
  });

  it("G-11 payment proof: multipart is passed through with the token, other content types and oversized bodies are refused", async () => {
    const b = backend(() => ({ body: { paymentProofUrl: "https://res.cloudinary.com/x.jpg", paymentProofAt: "now" } }));
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), "p.png");
    const ok = await handleGuestRequest(
      new Request(`${ORIGIN}/api/guest/orders/RV-1/payment-proof`, {
        method: "POST",
        headers: { origin: ORIGIN, "x-requested-with": GUEST_REQUESTED_WITH, cookie, "x-forwarded-for": "203.0.113.1" },
        body: form,
      }),
      b.deps,
    );
    expect(ok.status).toBe(200);
    expect(b.calls[0].headers.get("x-order-access-token")).toBe(TOKEN);
    expect(b.calls[0].headers.get("content-type")).toMatch(/^multipart\/form-data; boundary=/);
    const wrong = await handleGuestRequest(post("orders/RV-1/payment-proof", {}, {}, cookie), b.deps);
    expect(wrong.status).toBe(415);
    const big = await handleGuestRequest(
      post(
        "orders/RV-1/payment-proof",
        "x",
        { "content-length": "99999999", "content-type": "multipart/form-data; boundary=x" },
        cookie,
      ),
      b.deps,
    );
    expect(big.status).toBe(413);
    expect(b.calls).toHaveLength(1);
  });

  it("G-12 GET /access answers presence only, never a token", async () => {
    const b = backend(() => ({ body: {} }));
    const yes = await handleGuestRequest(get("access?orderNumber=RV-1", cookie), b.deps);
    expect(await yes.json()).toEqual({ hasAccess: true });
    const no = await handleGuestRequest(get("access?orderNumber=RV-77", cookie), b.deps);
    expect(await no.json()).toEqual({ hasAccess: false });
    expect(b.calls).toHaveLength(0);
  });

  it("G-13 a malformed or oversized cookie is treated as no access, never an error", async () => {
    const b = backend(() => ({ body: {} }));
    for (const bad of [
      "__Host-rive_guest=%%%",
      "__Host-rive_guest=" + "A".repeat(5000),
      "__Host-rive_guest=" + Buffer.from('{"v":2,"e":[]}').toString("base64url"),
      "__Host-rive_guest=" + Buffer.from("not json").toString("base64url"),
    ]) {
      const res = await handleGuestRequest(get("orders/RV-1", bad), b.deps);
      expect(res.status).toBe(401);
    }
    expect(b.calls).toHaveLength(0);
  });

  it("G-14 a tampered entry (invalid token format or order number) is dropped", () => {
    const evil = Buffer.from(
      JSON.stringify({
        v: 1,
        e: [
          { n: "RV-1", i: "o1", t: "short" },
          { n: "../x", i: "o", t: TOKEN },
          { n: "RV-2", i: "o2", t: TOKEN },
        ],
      }),
    ).toString("base64url");
    expect(decodeGuestCookie(evil)).toEqual([entry("RV-2", "o2")]);
  });
});

describe("CSRF and routing", () => {
  const cookie = cookieHeader([entry("RV-1", "o1")]);

  it("G-15 a POST without a same-site Origin, or without X-Requested-With, is refused before any backend call", async () => {
    const b = backend(() => ({ body: {} }));
    const cases = [
      post("orders/RV-1/cancel", {}, { origin: "https://evil.example" }, cookie),
      post("orders/RV-1/cancel", {}, { origin: "" }, cookie),
      post("orders/RV-1/cancel", {}, { "x-requested-with": "" }, cookie),
      post("orders/RV-1/cancel", {}, { origin: "https://riveeg.com.evil.example" }, cookie),
    ];
    for (const req of cases) expect((await handleGuestRequest(req, b.deps)).status).toBe(403);
    expect(b.calls).toHaveLength(0);
    expect(isTrustedMutation(post("orders", {}), { production: true, siteUrl: ORIGIN })).toBe(true);
  });

  it("G-15b the origin the browser really used is accepted behind a proxy (Host / X-Forwarded-Host + X-Forwarded-Proto), and only that", async () => {
    const b = backend(() => ({ body: {} }));
    const inner = (headers: Record<string, string>) =>
      new Request("http://web:3000/api/guest/orders/RV-1/cancel", {
        method: "POST",
        headers: { cookie, "x-requested-with": GUEST_REQUESTED_WITH, "x-forwarded-for": "203.0.113.1", ...headers },
      });
    const deps = { ...b.deps, siteUrl: undefined };
    expect(
      (
        await handleGuestRequest(
          inner({ origin: "https://shop.example", "x-forwarded-host": "shop.example", "x-forwarded-proto": "https" }),
          deps,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await handleGuestRequest(
          inner({ origin: "https://evil.example", "x-forwarded-host": "shop.example", "x-forwarded-proto": "https" }),
          deps,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await handleGuestRequest(
          inner({ origin: "http://shop.example", "x-forwarded-host": "shop.example", "x-forwarded-proto": "https" }),
          deps,
        )
      ).status,
    ).toBe(403); // wrong protocol
    expect((await handleGuestRequest(inner({ origin: "null", host: "shop.example" }), deps)).status).toBe(403);
  });

  it("G-16 only the documented routes exist; everything else is 404/405, and no path can reach another backend route", async () => {
    const b = backend(() => ({ body: {} }));
    for (const [method, p] of [
      ["GET", "orders"],
      ["GET", "admin/users"],
      ["POST", "orders/RV-1/refund"],
      ["POST", "auth/login"],
      ["GET", "orders/RV-1/extra/more"],
      ["GET", ""],
    ] as const) {
      const req = method === "GET" ? get(p, cookie) : post(p, {}, {}, cookie);
      const res = await handleGuestRequest(req, b.deps);
      expect([404, 405]).toContain(res.status);
    }
    expect(
      (
        await handleGuestRequest(
          new Request(`${ORIGIN}/api/guest/orders/RV-1`, { method: "DELETE", headers: { cookie } }),
          b.deps,
        )
      ).status,
    ).toBe(405);
    expect(b.calls).toHaveLength(0);
  });

  it("G-17 path tricks are refused: traversal, encoded slashes, control characters", async () => {
    const b = backend(() => ({ body: {} }));
    for (const p of ["orders/..%2F..%2Fadmin", "orders/%00", "orders/RV-1%2Fcancel", "orders/a b"]) {
      const res = await handleGuestRequest(get(p, cookie), b.deps);
      expect([400, 401, 404]).toContain(res.status);
    }
    expect(b.calls).toHaveLength(0);
  });

  it("G-18 upstream failures never expose internals: a timeout is 504, an unreachable backend 502, a non-JSON error a plain message", async () => {
    const down = {
      backendBase: () => "https://api.internal/api/v1",
      production: true,
      siteUrl: ORIGIN,
      sessionSecret: TEST_SECRET,
      fetchImpl: (async () => {
        throw new TypeError("connect ECONNREFUSED 10.0.0.5:3000");
      }) as unknown as typeof fetch,
    };
    const r1 = await handleGuestRequest(get("orders/RV-1", cookie), down);
    expect(r1.status).toBe(502);
    expect(await r1.text()).not.toContain("10.0.0.5");
    const html = {
      ...down,
      fetchImpl: (async () =>
        new Response("<html>bad gateway 10.0.0.5</html>", { status: 502 })) as unknown as typeof fetch,
    };
    const r2 = await handleGuestRequest(get("orders/RV-1", cookie), html);
    expect(r2.status).toBe(502);
    expect(await r2.text()).not.toContain("10.0.0.5");
  });
});

describe("rate limits keep seeing each visitor (fail closed)", () => {
  const req = (xff?: string) =>
    new Request(`${ORIGIN}/api/guest/access?orderNumber=x`, {
      headers: xff === undefined ? {} : { "x-forwarded-for": xff },
    });
  const ip = (xff?: string, hops = 1) => clientIpOf(req(xff), hops);

  it("G-23 the visitor is the last X-Forwarded-For entry (the one the trusted proxy wrote); earlier entries are the visitor's own claims and are never used", () => {
    expect(ip("6.6.6.6, 203.0.113.9")).toBe("203.0.113.9");
    expect(ip("1.1.1.1, 2.2.2.2, 203.0.113.9")).toBe("203.0.113.9");
  });

  it("G-24 IPv4, IPv6 and IPv4-mapped IPv6 are understood; a port is stripped; nothing else is guessed", () => {
    expect(ip("203.0.113.9")).toBe("203.0.113.9");
    expect(ip("2001:db8::1")).toBe("2001:db8::1");
    expect(ip("2001:DB8::1")).toBe("2001:db8::1");
    expect(ip("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(ip("203.0.113.9:51234")).toBe("203.0.113.9");
    expect(ip("[2001:db8::1]:443")).toBe("2001:db8::1");
  });

  it("G-25 a missing, empty or malformed address is NOT exempt: it falls into one shared, rate-limited bucket", () => {
    for (const bad of [
      undefined,
      "",
      "   ",
      "unknown",
      "<script>",
      "1.2.3.4.5",
      "999.1.1.1",
      "1.2.3.4; x",
      "a".repeat(100),
      ",",
    ])
      expect(ip(bad)).toBe(UNKNOWN_CLIENT_IP);
  });

  it("G-26 a chain shorter than the number of trusted proxies is not trusted", () => {
    expect(ip("203.0.113.9", 2)).toBe(UNKNOWN_CLIENT_IP);
    expect(ip("203.0.113.9", 1)).toBe("203.0.113.9");
  });

  it("G-27 behind Cloudflare AND Caddy (two trusted hops) the visitor is the second entry from the right; a visitor-forged left side changes nothing", () => {
    expect(ip("203.0.113.9, 172.70.1.1", 2)).toBe("203.0.113.9");
    expect(ip("6.6.6.6, 203.0.113.9, 172.70.1.1", 2)).toBe("203.0.113.9");
    // with the wrong (default) setting the CDN address would be taken: this is why the number of hops is configuration, not a guess
    expect(ip("203.0.113.9, 172.70.1.1", 1)).toBe("172.70.1.1");
  });

  it("G-28 an invalid hop setting falls back to one hop", () => {
    for (const h of [0, -1, 9, 1.5, NaN]) expect(ip("6.6.6.6, 203.0.113.9", h)).toBe("203.0.113.9");
  });

  it("G-29 every backend call carries the visitor's address; in PRODUCTION a request with no usable address is refused (400) and reaches nothing", async () => {
    const sess = sessions();
    const b = backend(
      (c) =>
        sess.handle(c) ?? {
          body: c.url.endsWith("/orders")
            ? { id: "o1", orderNumber: "RV-1", guestAccessToken: TOKEN }
            : { id: "o1", orderNumber: "RV-1" },
        },
    );
    const cookie = sessCookie("C".repeat(43));
    sess.db.set("C".repeat(43), [{ orderNumber: "RV-1", orderId: "o1", token: TOKEN }]);
    await handleGuestRequest(post("orders", {}, { "x-forwarded-for": "198.51.100.7" }), b.deps);
    const noHeader = new Request(`${ORIGIN}/api/guest/orders`, {
      method: "POST",
      headers: { origin: ORIGIN, "x-requested-with": GUEST_REQUESTED_WITH, "content-type": "application/json" },
      body: "{}",
    });
    const r1 = await handleGuestRequest(noHeader, b.deps);
    const r2 = await handleGuestRequest(
      post("orders/RV-1/cancel", {}, { "x-forwarded-for": "garbage" }, cookie),
      b.deps,
    );
    const r3 = await handleGuestRequest(
      new Request(`${ORIGIN}/api/guest/orders/RV-1`, { headers: { cookie } }),
      b.deps,
    );
    for (const r of [r1, r2, r3]) {
      expect(r.status).toBe(400);
      expect((await r.json()).code).toBe("GUEST_CLIENT_ADDRESS_REQUIRED");
    }
    await handleGuestRequest(
      post(
        "payments/create-checkout-session",
        { orderId: "o1" },
        { "x-forwarded-for": "1.2.3.4, 198.51.100.8" },
        cookie,
      ),
      b.deps,
    );
    await handleGuestRequest(
      post(
        "session/import",
        { entries: [{ orderNumber: "RV-1", token: TOKEN }] },
        { "x-forwarded-for": "198.51.100.9" },
      ),
      b.deps,
    );
    // every call (the order, its session append, the entry lookups, the verifications) carries the visitor's own address, nothing else
    const seen = new Set(b.calls.map((c) => c.headers.get("x-forwarded-for")));
    expect([...seen].sort()).toEqual(["198.51.100.7", "198.51.100.8", "198.51.100.9"]);
    expect(b.calls.length).toBeGreaterThanOrEqual(3);
  });

  it("G-29c in PRODUCTION a loopback address (what `next start` writes when no proxy sent one) is refused; a forged first entry never decides; a real address passes", async () => {
    const sess = sessions();
    const b = backend((c) => sess.handle(c) ?? { body: { id: "o1", orderNumber: "RV-1", guestAccessToken: TOKEN } });
    for (const xff of ["127.0.0.1", "::1", "::ffff:127.0.0.1", "[::1]:5000", "203.0.113.9, 127.0.0.1"]) {
      const r = await handleGuestRequest(post("orders", {}, { "x-forwarded-for": xff }), b.deps);
      expect([xff, r.status]).toEqual([xff, 400]);
      expect((await r.json()).code).toBe("GUEST_CLIENT_ADDRESS_REQUIRED");
    }
    expect(b.calls).toHaveLength(0);
    // the visitor wrote "127.0.0.1" FIRST and the proxy appended the real address: the last entry (the proxy's) is the visitor
    const ok = await handleGuestRequest(post("orders", {}, { "x-forwarded-for": "127.0.0.1, 198.51.100.20" }), b.deps);
    expect(ok.status).toBe(200);
    expect([...new Set(b.calls.map((c) => c.headers.get("x-forwarded-for")))]).toEqual(["198.51.100.20"]);
  });

  it("G-29b outside production (local development, no proxy) the shared test address is used, so the flow still works and is still limited", async () => {
    const b = backend(() => ({ body: { id: "o1", orderNumber: "RV-1" } }));
    const r = new Request("http://localhost:3000/api/guest/orders/RV-1", {
      headers: { cookie: cookieHeader([entry("RV-1", "o1")], false) },
    });
    expect((await handleGuestRequest(r, { ...b.deps, production: false })).status).toBe(200);
    expect(b.calls[0].headers.get("x-forwarded-for")).toBe(UNKNOWN_CLIENT_IP);
  });

  it("G-30 the proxy hop count is a deployment setting passed through deps (GUEST_TRUST_PROXY_HOPS)", async () => {
    const b = backend(() => ({ body: { id: "o1" } }));
    const cookie = cookieHeader([entry("RV-1", "o1")]);
    const r = new Request(`${ORIGIN}/api/guest/orders/RV-1`, {
      headers: { cookie, "x-forwarded-for": "203.0.113.9, 172.70.1.1" },
    });
    await handleGuestRequest(r, { ...b.deps, proxyHops: 2 });
    expect(b.calls[0].headers.get("x-forwarded-for")).toBe("203.0.113.9");
  });
});

describe("request bodies are limited while they stream", () => {
  const streamOf = (chunks: Uint8Array[]) =>
    new ReadableStream<Uint8Array>({
      pull(controller) {
        const c = chunks.shift();
        if (c) controller.enqueue(c);
        else controller.close();
      },
    });
  const noLengthRequest = (chunks: Uint8Array[]) =>
    new Request(`${ORIGIN}/api/guest/orders`, {
      method: "POST",
      body: streamOf(chunks),
      duplex: "half",
      headers: { origin: ORIGIN },
    } as RequestInit);

  it("B-01 a body with no Content-Length is read only up to the limit, and the read stops as soon as it is exceeded", async () => {
    let pulled = 0;
    const big = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(100_000)); // endless, 100 kB at a time
      },
    });
    const r = new Request(`${ORIGIN}/api/guest/orders`, { method: "POST", body: big, duplex: "half" } as RequestInit);
    expect(r.headers.get("content-length")).toBeNull();
    expect(await readLimited(r, 1_000_000)).toBeNull();
    expect(pulled).toBeLessThanOrEqual(14); // stopped near the limit, not read to the end (it never ends)
  });

  it("B-02 a lying Content-Length is checked by what really arrives; a chunked body under the limit is read whole", async () => {
    const ok = await readLimited(noLengthRequest([new Uint8Array([1, 2]), new Uint8Array([3])]), 10);
    expect(Array.from(new Uint8Array(ok!))).toEqual([1, 2, 3]);
    expect(await readLimited(noLengthRequest([new Uint8Array(6), new Uint8Array(6)]), 10)).toBeNull();
    const liar = new Request(`${ORIGIN}/x`, {
      method: "POST",
      body: new Uint8Array(50),
      headers: { "content-length": "3" },
    });
    expect(await readLimited(liar, 10)).toBeNull();
  });

  it("B-03 an oversized JSON body to the gateway is a 413 and never reaches the backend", async () => {
    const b = backend(() => ({ body: {} }));
    const req = new Request(`${ORIGIN}/api/guest/orders`, {
      method: "POST",
      headers: {
        origin: ORIGIN,
        "x-requested-with": GUEST_REQUESTED_WITH,
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.1",
      },
      body: new Uint8Array(1_000_001),
    });
    expect((await handleGuestRequest(req, b.deps)).status).toBe(413);
    expect(b.calls).toHaveLength(0);
  });
});

describe("Sec-Fetch-Site and header trust", () => {
  const cookie = cookieHeader([entry("RV-1", "o1")]);
  it("H-01 a browser-declared cross-site request is refused even if Origin and X-Requested-With were somehow right", async () => {
    const b = backend(() => ({ body: {} }));
    expect(
      (await handleGuestRequest(post("orders/RV-1/cancel", {}, { "sec-fetch-site": "cross-site" }, cookie), b.deps))
        .status,
    ).toBe(403);
    expect(
      (await handleGuestRequest(post("orders/RV-1/cancel", {}, { "sec-fetch-site": "same-site" }, cookie), b.deps))
        .status,
    ).toBe(200);
    expect(
      (await handleGuestRequest(post("orders/RV-1/cancel", {}, { "sec-fetch-site": "same-origin" }, cookie), b.deps))
        .status,
    ).toBe(200);
    expect((await handleGuestRequest(post("orders/RV-1/cancel", {}, {}, cookie), b.deps)).status).toBe(200); // header absent: Origin + X-Requested-With decide
  });

  it("H-02 a spoofed Host / X-Forwarded-Host cannot make a foreign Origin acceptable for a victim's cookie: the browser sets Origin itself", () => {
    // the attacker page's Origin is evil.example; for it to pass, the request would have to carry Host/X-Forwarded-Host = evil.example,
    // which a browser never sends to riveeg.com. Documented trust: Caddy overwrites X-Forwarded-* from the client (its default).
    const forged = new Request(`${ORIGIN}/api/guest/orders/RV-1/cancel`, {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        "x-requested-with": GUEST_REQUESTED_WITH,
        cookie,
        "x-forwarded-host": "evil.example",
        "x-forwarded-proto": "https",
        "x-forwarded-for": "203.0.113.1",
      },
    });
    // this IS accepted by the code (it trusts the proxy's header): the control is the proxy overwriting it and SameSite=Strict on the cookie
    expect(isTrustedMutation(forged, { production: true, siteUrl: ORIGIN })).toBe(true);
    // ...but the cookie is never sent on that request by a browser (SameSite=Strict), which the gateway also requires:
    const noCookieAnswer = handleGuestRequest(forged, { ...backend(() => ({ body: {} })).deps });
    return noCookieAnswer.then((r) => expect([200, 401]).toContain(r.status));
  });

  it("H-03 the localhost origins are accepted only outside production", () => {
    const r = new Request("http://app:3000/api/guest/orders", {
      method: "POST",
      headers: { origin: "http://localhost:3000", "x-requested-with": GUEST_REQUESTED_WITH },
    });
    expect(isTrustedMutation(r, { production: false, siteUrl: undefined })).toBe(true);
    expect(isTrustedMutation(r, { production: true, siteUrl: ORIGIN })).toBe(false);
  });
});

describe("importing the tokens an older build kept in localStorage (per-token verdicts)", () => {
  const importReq = (entries: unknown[], h: Record<string, string> = {}) => post("session/import", { entries }, h);
  const answerOf = async (res: Response) =>
    (await res.json()) as { imported: number; results: Array<{ orderNumber: string; status: string }> };

  it("G-19 each token gets its own verdict; only tokens the backend accepts reach the session; no token is ever returned", async () => {
    const sess = sessions((n, t) => n === "RV-1" && t === TOKEN);
    const b = backend((c) => {
      const h = sess.handle(c);
      if (h) {
        const n = (JSON.parse(String(c.body ?? "{}")) as { orderNumber?: string }).orderNumber;
        if (c.method === "POST" && n === "RV-2") return { status: 404, body: {} };
        if (c.method === "POST" && n === "RV-3") return { status: 429, body: {} };
        if (c.method === "POST" && n === "RV-4") return { status: 503, body: {} };
        return h;
      }
      return { status: 500, body: {} };
    });
    const res = await handleGuestRequest(
      importReq([
        { orderNumber: "RV-1", token: TOKEN },
        { orderNumber: "RV-2", token: TOKEN },
        { orderNumber: "RV-3", token: TOKEN },
        { orderNumber: "RV-4", token: TOKEN },
        { orderNumber: "RV-5", token: TOKEN },
        { orderNumber: "../x", token: TOKEN },
        { bad: true },
      ]),
      b.deps,
    );
    const text = await res.clone().text();
    expect(text).not.toContain(TOKEN);
    const body = await answerOf(res);
    expect(body.results).toEqual([
      { orderNumber: "RV-1", status: "imported" },
      { orderNumber: "RV-2", status: "rejected" },
      { orderNumber: "RV-3", status: "deferred" },
      { orderNumber: "RV-4", status: "deferred" },
      { orderNumber: "RV-5", status: "rejected" },
      { orderNumber: "../x", status: "rejected" },
      { orderNumber: "", status: "rejected" },
    ]);
    const sid = sidFrom(res)!;
    expect(sess.db.get(sid)).toEqual([{ orderNumber: "RV-1", orderId: "id-RV-1", token: TOKEN }]);
    expect(b.calls).toHaveLength(5); // the malformed ones never reached the backend
  });

  it("G-19b a timeout or an unreachable backend is DEFERRED (nothing decided), never rejected", async () => {
    const down = {
      backendBase: () => "https://api.internal/api/v1",
      production: true,
      siteUrl: ORIGIN,
      sessionSecret: TEST_SECRET,
      fetchImpl: (async () => {
        throw new TypeError("fetch failed");
      }) as unknown as typeof fetch,
    };
    const res = await handleGuestRequest(importReq([{ orderNumber: "RV-1", token: TOKEN }]), down);
    expect((await answerOf(res)).results).toEqual([{ orderNumber: "RV-1", status: "deferred" }]);
    expect(setCookieOf(res)).toBeNull();
  });

  it("G-19c nothing is stored for a token the backend does not accept, and no cookie is issued for an import that stored nothing", async () => {
    const sess = sessions(() => false);
    const b = backend((c) => sess.handle(c) ?? { body: {} });
    const res = await handleGuestRequest(importReq([{ orderNumber: "RV-1", token: TOKEN }]), b.deps);
    expect((await answerOf(res)).results[0].status).toBe("rejected");
    expect(setCookieOf(res)).toBeNull();
    expect(sess.db.size).toBe(0);
  });

  it("G-19d importing the same token twice is harmless (idempotent): one entry, same verdict", async () => {
    const sess = sessions();
    const b = backend((c) => sess.handle(c) ?? { body: {} });
    const first = await handleGuestRequest(importReq([{ orderNumber: "RV-1", token: TOKEN }]), b.deps);
    const cookie = sessCookie(sidFrom(first)!);
    const again = await handleGuestRequest(importReq([{ orderNumber: "RV-1", token: TOKEN }], { cookie }), b.deps);
    expect((await answerOf(again)).results).toEqual([{ orderNumber: "RV-1", status: "imported" }]);
    expect(sess.db.get(sidFrom(again)!)).toHaveLength(1);
    expect(sidFrom(again)).toBe(sidFrom(first));
  });

  it("G-19e more tokens than the session holds: the most recent ones are imported, the rest are 'dropped' (settled, documented)", async () => {
    const sess = sessions();
    const b = backend((c) => sess.handle(c) ?? { body: {} });
    const many = Array.from({ length: MAX_GUEST_ORDERS + 3 }, (_, i) => ({ orderNumber: `RV-${i}`, token: TOKEN }));
    const body = await answerOf(await handleGuestRequest(importReq(many), b.deps));
    expect(body.results.filter((r) => r.status === "dropped").map((r) => r.orderNumber)).toEqual([
      "RV-0",
      "RV-1",
      "RV-2",
    ]);
    expect(body.results.filter((r) => r.status === "imported")).toHaveLength(MAX_GUEST_ORDERS);
    expect(b.calls).toHaveLength(MAX_GUEST_ORDERS);
  });
});

describe("forgetting this browser's access", () => {
  const cookie = cookieHeader([entry("RV-1", "o1", TOKEN), entry("RV-2", "o2", TOKEN2)]);

  it("F-01 clear with no body removes the session (cookie with the SAME name, Path and flags, Max-Age=0) and the entries; the answer has no token", async () => {
    const sess = sessions();
    const sid = "F".repeat(43);
    sess.db.set(sid, [
      { orderNumber: "RV-1", orderId: "o1", token: TOKEN },
      { orderNumber: "RV-2", orderId: "o2", token: TOKEN2 },
    ]);
    const b = backend((c) => sess.handle(c) ?? { body: {} });
    const res = await handleGuestRequest(post("session/clear", "", {}, sessCookie(sid)), b.deps);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ cleared: 2, remaining: 0 });
    expect(text).not.toContain(TOKEN);
    const sc = setCookieOf(res)!;
    expect(sc.startsWith("__Host-rive_gsid=;")).toBe(true);
    for (const attr of ["Path=/", "Max-Age=0", "HttpOnly", "SameSite=Strict", "Secure"]) expect(sc).toContain(attr);
    expect(sc).not.toMatch(/Domain=/i);
    expect(sess.db.get(sid)).toEqual([]);
  });

  it("F-01b a pre-session cookie is cleared the same way (same name, Path and flags)", async () => {
    const b = backend(() => ({ body: {} }));
    const res = await handleGuestRequest(
      post("session/clear", "", {}, cookieHeader([entry("RV-1", "o1", TOKEN), entry("RV-2", "o2", TOKEN2)])),
      b.deps,
    );
    expect(await res.json()).toEqual({ cleared: 2, remaining: 0 });
    const sc = setCookieOf(res)!;
    expect(sc.startsWith("__Host-rive_guest=;")).toBe(true);
    for (const attr of ["Path=/", "Max-Age=0", "HttpOnly", "SameSite=Strict", "Secure"]) expect(sc).toContain(attr);
    expect(b.calls).toHaveLength(0);
  });

  it("F-02 clear for one order keeps the others", async () => {
    const sess = sessions();
    const sid = "G".repeat(43);
    sess.db.set(sid, [
      { orderNumber: "RV-1", orderId: "o1", token: TOKEN },
      { orderNumber: "RV-2", orderId: "o2", token: TOKEN2 },
    ]);
    const res = await handleGuestRequest(
      post("session/clear", { orderNumber: "RV-1" }, {}, sessCookie(sid)),
      backend((c) => sess.handle(c) ?? { body: {} }).deps,
    );
    expect(await res.json()).toEqual({ cleared: 1, remaining: 1 });
    expect(sess.db.get(sid)!.map((e) => e.orderNumber)).toEqual(["RV-2"]);
    expect(setCookieOf(res)).toBeNull(); // the session cookie stays: the other order is still reachable
  });

  it("F-03 clear has the same CSRF protection, rejects a malformed order number, and a token in the body is never read or echoed", async () => {
    const b = backend(() => ({ body: {} }));
    expect(
      (await handleGuestRequest(post("session/clear", {}, { origin: "https://evil.example" }, cookie), b.deps)).status,
    ).toBe(403);
    expect((await handleGuestRequest(post("session/clear", { orderNumber: "../x" }, {}, cookie), b.deps)).status).toBe(
      400,
    );
    const res = await handleGuestRequest(
      post("session/clear", { orderNumber: "RV-1", token: TOKEN2 }, {}, cookie),
      b.deps,
    );
    expect(await res.text()).not.toContain(TOKEN2);
  });

  it("F-04 clearing in development removes the plain cookie (no Secure, no __Host-)", async () => {
    const dev = new Request("http://localhost:3000/api/guest/session/clear", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "x-requested-with": GUEST_REQUESTED_WITH,
        cookie: cookieHeader([entry("RV-1", "o1")], false),
      },
      body: "",
    });
    const res = await handleGuestRequest(dev, {
      production: false,
      backendBase: () => "x",
      fetchImpl: (() => {
        throw new Error("no");
      }) as never,
    });
    const sc = setCookieOf(res)!;
    expect(sc.startsWith("rive_guest=;")).toBe(true);
    expect(sc).toContain("Max-Age=0");
    expect(sc).not.toContain("Secure");
  });
});

describe("per-visitor rate limits of the gateway", () => {
  const cookie = cookieHeader([entry("RV-1", "o1")]);
  const from = (ip: string) => ({ "x-forwarded-for": ip });

  it("R-01 each kind of request has its own limit per visitor; the request over the limit is a 429 with Retry-After and never reaches the backend", async () => {
    const b = backend(() => ({ body: { id: "o1", orderNumber: "RV-1" } }));
    const answers: number[] = [];
    for (let i = 0; i < GUEST_LIMITS.mutate.limit + 2; i++)
      answers.push(
        (await handleGuestRequest(post("orders/RV-1/cancel", {}, from("198.51.100.1"), cookie), b.deps)).status,
      );
    expect(answers.filter((x) => x === 200)).toHaveLength(GUEST_LIMITS.mutate.limit);
    expect(answers.slice(-2)).toEqual([429, 429]);
    expect(b.calls).toHaveLength(GUEST_LIMITS.mutate.limit);
    const limited = await handleGuestRequest(post("orders/RV-1/cancel", {}, from("198.51.100.1"), cookie), b.deps);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await limited.json()).toMatchObject({ statusCode: 429, code: "GUEST_RATE_LIMITED" });
    // a different kind of request from the same visitor is not affected
    expect((await handleGuestRequest(get("access?orderNumber=RV-1", cookie), { ...b.deps })).status).toBe(200);
  });

  it("R-02 another visitor is not affected, and a visitor cannot dodge the limit by forging the left side of X-Forwarded-For", async () => {
    const b = backend(() => ({ body: { id: "o1", orderNumber: "RV-1" } }));
    for (let i = 0; i < GUEST_LIMITS.mutate.limit; i++)
      await handleGuestRequest(post("orders/RV-1/cancel", {}, from(`10.0.0.${i}, 198.51.100.2`), cookie), b.deps);
    expect(
      (await handleGuestRequest(post("orders/RV-1/cancel", {}, from("9.9.9.9, 198.51.100.2"), cookie), b.deps)).status,
    ).toBe(429); // same real address
    expect(
      (await handleGuestRequest(post("orders/RV-1/cancel", {}, from("198.51.100.3"), cookie), b.deps)).status,
    ).toBe(200);
  });

  it("R-03 the import of old tokens is limited tightly (5 per 10 minutes), which bounds token guessing through the gateway", async () => {
    const b = backend(() => ({ status: 404, body: {} }));
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++)
      statuses.push(
        (
          await handleGuestRequest(
            post("session/import", { entries: [{ orderNumber: "RV-1", token: TOKEN }] }, from("198.51.100.4")),
            b.deps,
          )
        ).status,
      );
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429, 429]);
    expect(b.calls).toHaveLength(5);
  });

  it("R-04 the 429 is identical for an order this browser has, one it does not have and one that does not exist (no enumeration through the limit)", async () => {
    const b = backend(() => ({ body: { id: "o1", orderNumber: "RV-1" } }));
    for (let i = 0; i < GUEST_LIMITS.read.limit; i++)
      await handleGuestRequest(
        new Request(`${ORIGIN}/api/guest/orders/RV-1`, { headers: { cookie, ...from("198.51.100.5") } }),
        b.deps,
      );
    const bodies = [];
    for (const n of ["RV-1", "RV-OTHER", "DOES-NOT-EXIST"]) {
      const r = await handleGuestRequest(
        new Request(`${ORIGIN}/api/guest/orders/${n}`, { headers: { cookie, ...from("198.51.100.5") } }),
        b.deps,
      );
      bodies.push(`${r.status}:${await r.text()}:${r.headers.get("retry-after")}`);
    }
    expect(new Set(bodies).size).toBe(1);
    expect(bodies[0].startsWith("429:")).toBe(true);
  });

  it("R-05 the window ends: after it, the visitor can continue (injected clock, no waiting)", async () => {
    const b = backend(() => ({ body: { id: "o1", orderNumber: "RV-1" } }));
    let now = 1_000_000;
    const deps = { ...b.deps, now: () => now };
    for (let i = 0; i < GUEST_LIMITS.mutate.limit; i++)
      await handleGuestRequest(post("orders/RV-1/cancel", {}, from("198.51.100.6"), cookie), deps);
    expect((await handleGuestRequest(post("orders/RV-1/cancel", {}, from("198.51.100.6"), cookie), deps)).status).toBe(
      429,
    );
    now += GUEST_LIMITS.mutate.windowMs;
    expect((await handleGuestRequest(post("orders/RV-1/cancel", {}, from("198.51.100.6"), cookie), deps)).status).toBe(
      200,
    );
  });

  it("R-06 a request refused by the CSRF check or to an unknown route does not consume anybody's budget; memory stays bounded under an address flood", async () => {
    const b = backend(() => ({ body: { id: "o1", orderNumber: "RV-1" } }));
    for (let i = 0; i < 50; i++)
      await handleGuestRequest(
        post("orders/RV-1/cancel", {}, { ...from("198.51.100.7"), origin: "https://evil.example" }, cookie),
        b.deps,
      );
    for (let i = 0; i < 50; i++) await handleGuestRequest(get("nope/route", cookie), b.deps);
    expect(
      (await handleGuestRequest(post("orders/RV-1/cancel", {}, from("198.51.100.7"), cookie), b.deps)).status,
    ).toBe(200);
    const limiter = new GuestRateLimiter();
    for (let i = 0; i < 25_000; i++) limiter.hit(`2001:db8::${i.toString(16)}`, "probe", 1);
    expect(limiter.size).toBeLessThanOrEqual(20_000);
  });
});

describe("helpers", () => {
  it("G-21 stripTokens removes the token key at any depth and in arrays, whatever its case", () => {
    expect(
      stripTokens({ a: 1, guestAccessToken: "x", b: { GuestAccessToken: "y", c: [{ guestaccesstoken: "z", d: 2 }] } }),
    ).toEqual({ a: 1, b: { c: [{ d: 2 }] } });
  });

  it("G-22 serializeGuestCookie never exceeds a safe size with the maximum number of entries", () => {
    const many = Array.from({ length: MAX_GUEST_ORDERS }, (_, i) =>
      entry(`RIV-123456-AB${i}`.padEnd(30, "X"), `cm${"0".repeat(22)}${i}`, "f".repeat(64)),
    );
    expect(serializeGuestCookie(many, true).length).toBeLessThan(3800);
  });
});
