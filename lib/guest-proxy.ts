/**
 * F-06. The storefront's own same-origin endpoints for everything that needs a guest order access token.
 * The browser calls /api/guest/...; THIS code (running on the storefront's server) adds the token from the HttpOnly cookie
 * (lib/guest-session.ts) to the request it forwards to the backend, and removes any token from what it returns. The token never
 * reaches browser JavaScript.
 *
 * Only the routes below exist; every other path is a 404. State-changing requests must come from this site (Origin header)
 * and carry X-Requested-With, which a cross-site page cannot send without a CORS pre-flight this server never grants; the cookie
 * is also SameSite=Strict. The backend still validates every token on every call.
 */
import { getBaseUrl } from "@/lib/api";
import { isIP } from "node:net";
import { GuestRateLimiter, defaultGuestRateLimiter, type GuestRouteClass } from "@/lib/guest-rate-limit";
import { SITE_URL } from "@/lib/seo";
import {
  decodeGuestCookie,
  findByOrderId,
  findByOrderNumber,
  isGuestEntry,
  isListedEntry,
  guestCookieName,
  guestSessionCookieName,
  guestSecretMissing,
  isValidSessionId,
  LEGACY_GUEST_COOKIE_COMPAT_UNTIL,
  newSessionId,
  sessionSecretOf,
  readCookie,
  serializeClearedGuestCookie,
  serializeClearedSessionCookie,
  serializeGuestCookie,
  withoutEntry,
  serializeSessionCookie,
  type GuestEntry,
  MAX_GUEST_ORDERS,
} from "@/lib/guest-session";

export const GUEST_REQUESTED_WITH = "rive-store";
export const ORDER_TOKEN_HEADER = "X-Order-Access-Token";
const JSON_LIMIT_BYTES = 1_000_000;
const PROOF_LIMIT_BYTES = 12_000_000;
const JSON_TIMEOUT_MS = 10_000;
const PROOF_TIMEOUT_MS = 60_000;
const ORDER_NUMBER = /^[A-Za-z0-9_.:-]{1,128}$/;

export interface GuestProxyDeps {
  backendBase?: () => string;
  fetchImpl?: typeof fetch;
  production?: boolean;
  siteUrl?: string;
  /** How many reverse proxies sit in front of this server and append to X-Forwarded-For (default: GUEST_TRUST_PROXY_HOPS or 1). */
  proxyHops?: number;
  /** Per-visitor limits of this gateway (tests pass their own; production uses the process-wide one). */
  rateLimiter?: GuestRateLimiter;
  /** Signing secret for session ids (tests pass one; production reads GUEST_SESSION_SECRET). */
  sessionSecret?: string;
  now?: () => number;
}

/** Which limit a request counts against; null = not one of the gateway's routes (it will be a 404 / 405 anyway). */
export function routeClassOf(method: string, segs: string[]): GuestRouteClass | null {
  const [a, b, c] = segs;
  if (method === "GET" && a === "access" && segs.length === 1) return "probe";
  if (method === "GET" && a === "orders" && segs.length === 2) return "read";
  if (method !== "POST") return null;
  if (a === "session" && b === "import" && segs.length === 2) return "import";
  if (a === "orders" && segs.length === 1) return "create";
  if (a === "orders" && segs.length === 3 && (c === "cancel" || c === "payment-proof")) return "mutate";
  if (a === "payments" && b === "create-checkout-session" && segs.length === 2) return "mutate";
  if (a === "session" && b === "clear" && segs.length === 2) return "mutate";
  if (a === "session" && b === "ensure" && segs.length === 2) return "probe"; // cookie only, no backend call
  return null;
}

function json(body: unknown, status: number, extra?: Headers): Response {
  const headers = extra ?? new Headers();
  headers.set("content-type", "application/json");
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(body), { status, headers });
}

const fail = (status: number, code: string, message: string) => json({ statusCode: status, code, message }, status);

/** Remove any access token from a value that is about to be returned to the browser. */
export function stripTokens<T>(value: T): T {
  if (Array.isArray(value)) return value.map(stripTokens) as unknown as T;
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k.toLowerCase() === "guestaccesstoken") continue;
      out[k] = stripTokens(v);
    }
    return out as T;
  }
  return value;
}

function allowedOrigins(request: Request, deps: GuestProxyDeps, production: boolean): Set<string> {
  const set = new Set<string>();
  const add = (value: string | undefined | null) => {
    if (!value) return;
    try {
      set.add(new URL(value).origin);
    } catch {
      /* ignore */
    }
  };
  // The origin the browser used to reach THIS server: its Host (or the proxy's X-Forwarded-Host) with the protocol it used.
  // A page on another site cannot make a browser send an Origin equal to the host it is posting to, which is the whole check.
  let proto = "";
  try {
    proto = new URL(request.url).protocol.replace(":", "");
    add(request.url); // the server's own view (it may be an internal host name behind a proxy)
  } catch {
    /* ignore */
  }
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").split(",")[0].trim();
  if (host && /^[A-Za-z0-9.:\[\]-]+$/.test(host)) add(`${forwardedProto || proto || "https"}://${host}`);
  add(deps.siteUrl ?? process.env.NEXT_PUBLIC_SITE_URL ?? SITE_URL);
  if (!production) {
    for (const o of ["http://localhost:3000", "http://127.0.0.1:3000"]) add(o);
  }
  return set;
}

/** CSRF guard for requests that change something. */
export function isTrustedMutation(request: Request, deps: GuestProxyDeps = {}): boolean {
  const production = deps.production ?? process.env.NODE_ENV === "production";
  // A browser always states how the request relates to the site, and a page cannot change it. "cross-site" is never ours; when the
  // header is absent (an old browser, a non-browser client) the Origin and X-Requested-With checks below decide on their own.
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite !== null && fetchSite !== "same-origin" && fetchSite !== "same-site" && fetchSite !== "none")
    return false;
  const origin = request.headers.get("origin");
  if (!origin || !allowedOrigins(request, deps, production).has(origin)) return false;
  return request.headers.get("x-requested-with") === GUEST_REQUESTED_WITH;
}

/**
 * Reads the body but never more than `limit` bytes: the limit is enforced WHILE streaming (not only by Content-Length, which a client may
 * omit or lie about), and the read stops at once when it is exceeded. null = too large.
 */
export async function readLimited(request: Request, limit: number): Promise<ArrayBuffer | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > limit) return null;
  if (!request.body) return new ArrayBuffer(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out.buffer;
}

interface Upstream {
  status: number;
  data: unknown;
  ok: boolean;
}

async function rawCallBackend(
  deps: GuestProxyDeps,
  path: string,
  init: { method: "GET" | "POST"; body?: BodyInit; headers?: Record<string, string>; timeoutMs: number },
): Promise<Upstream | Response> {
  const base = (deps.backendBase ?? getBaseUrl)();
  const doFetch = deps.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs);
  try {
    const res = await doFetch(`${base}${path}`, {
      method: init.method,
      body: init.body,
      headers: init.headers,
      cache: "no-store",
      signal: controller.signal,
    });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { status: res.status, data, ok: res.ok };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError")
      return fail(504, "GUEST_UPSTREAM_TIMEOUT", "The request timed out.");
    return fail(502, "GUEST_UPSTREAM_UNREACHABLE", "The server could not be reached.");
  } finally {
    clearTimeout(timer);
  }
}

const isResponse = (v: Upstream | Response): v is Response => v instanceof Response;

/** Shared bucket for visitors whose address cannot be determined: they are still rate limited (together), never exempt. */
export const UNKNOWN_CLIENT_IP = "192.0.2.255"; // TEST-NET-1: never a real visitor

function normalizeIp(raw: string): string | null {
  let v = raw.trim();
  if (!v || v.length > 60) return null;
  // "[::1]:443" and "1.2.3.4:443": the port is dropped, nothing else is guessed
  const bracket = /^\[([0-9a-fA-F:.]+)\](?::\d{1,5})?$/.exec(v);
  if (bracket) v = bracket[1];
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(v)) v = v.slice(0, v.lastIndexOf(":"));
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(v);
  if (mapped) v = mapped[1]; // IPv4-mapped IPv6 is the same visitor as the IPv4 address
  return isIP(v) !== 0 ? v.toLowerCase() : null;
}

/**
 * A loopback address is never a visitor on the internet. `next start` fills X-Forwarded-For with the TCP peer ("127.0.0.1") when the request
 * carried no such header at all, i.e. when nobody in front of this server wrote one (a request that reached the server around the proxy, or a
 * proxy that is not configured to forward the address). In production that must not be taken for a visitor.
 */
export function isLoopbackIp(ip: string): boolean {
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip) || ip === "::1" || ip === "0:0:0:0:0:0:0:1";
}

/**
 * The visitor's address, from the X-Forwarded-For chain that the trusted reverse proxy(ies) wrote: the entry `hops` places from the
 * right (1 = the last entry, written by the one proxy in front of us). Entries further left are whatever the visitor claimed and are
 * never used. It is passed to the backend as the only X-Forwarded-For entry so the backend's per-visitor limits keep counting each visitor
 * separately (the backend skips throttling for internal callers without a forwarded address, THROTTLE_SKIP_INTERNAL).
 * Fail closed: a missing, short or malformed chain returns UNKNOWN_CLIENT_IP, a real address that is rate limited as one shared bucket.
 */
export function clientIpOf(request: Request, hops = Number(process.env.GUEST_TRUST_PROXY_HOPS ?? "1")): string {
  const chain = request.headers.get("x-forwarded-for");
  const h = Number.isInteger(hops) && hops >= 1 && hops <= 5 ? hops : 1;
  if (!chain) return UNKNOWN_CLIENT_IP;
  const parts = chain
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < h) return UNKNOWN_CLIENT_IP;
  return normalizeIp(parts[parts.length - h]) ?? UNKNOWN_CLIENT_IP;
}

/** The answer for the browser: the backend's status and JSON (minus any token); a non-JSON backend error becomes a plain one. */
function relay(up: Upstream, setCookie?: string): Response {
  const headers = new Headers();
  if (setCookie) headers.append("set-cookie", setCookie);
  if (up.data === null || typeof up.data !== "object") {
    return up.ok
      ? json({}, up.status, headers)
      : json({ statusCode: up.status, message: `Request failed with status ${up.status}` }, up.status, headers);
  }
  return json(stripTokens(up.data), up.status, headers);
}

/** The entries still readable from the pre-RIV-REV-090 cookie (time-bounded compatibility, see lib/guest-session.ts). */
function legacyEntriesOf(request: Request, production: boolean, nowMs: number): GuestEntry[] {
  if (nowMs >= LEGACY_GUEST_COOKIE_COMPAT_UNTIL) return [];
  return decodeGuestCookie(readCookie(request.headers.get("cookie"), guestCookieName(production)));
}

const hasLegacyCookie = (request: Request, production: boolean): boolean =>
  readCookie(request.headers.get("cookie"), guestCookieName(production)) !== null;

const noAccess = () => fail(401, "GUEST_ACCESS_MISSING", "This browser has no access to that order.");

export async function handleGuestRequest(request: Request, deps: GuestProxyDeps = {}): Promise<Response> {
  const production = deps.production ?? process.env.NODE_ENV === "production";
  const url = new URL(request.url);
  const idx = url.pathname.indexOf("/api/guest/");
  if (idx < 0) return fail(404, "GUEST_ROUTE_NOT_FOUND", "Not found");
  const segs = url.pathname
    .slice(idx + "/api/guest/".length)
    .split("/")
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return "\u0000";
      }
    });
  const method = request.method.toUpperCase();
  const [a, b, c] = segs;

  if (method !== "GET" && method !== "POST") return fail(405, "GUEST_METHOD_NOT_ALLOWED", "Method not allowed");
  if (method === "POST" && !isTrustedMutation(request, { ...deps, production })) {
    return fail(403, "GUEST_CSRF_REJECTED", "The request did not come from this site.");
  }
  if (segs.some((s) => s === "\u0000")) return fail(400, "GUEST_BAD_PATH", "Bad request");

  const ip = clientIpOf(request, deps.proxyHops);
  // In production every visitor arrives through the reverse proxy, which always states the visitor's address. No usable address means
  // the proxy is missing or misconfigured (or someone reached this server around it): refuse, loudly, instead of letting everybody share
  // one rate-limit bucket that a single abuser could exhaust for all. Outside production the shared test address is used.
  if (production && (ip === UNKNOWN_CLIENT_IP || isLoopbackIp(ip))) {
    return fail(400, "GUEST_CLIENT_ADDRESS_REQUIRED", "The request cannot be processed.");
  }
  // Per-visitor limit, BEFORE any cookie is read, any body is read or the backend is called. The answer is the same whatever the
  // order number is and whether or not it exists, so it tells nothing about orders.
  const kind = routeClassOf(method, segs);
  if (kind) {
    const verdict = (deps.rateLimiter ?? defaultGuestRateLimiter).hit(ip, kind, (deps.now ?? Date.now)());
    if (!verdict.ok) {
      const h = new Headers({ "retry-after": String(verdict.retryAfterSec) });
      return json(
        { statusCode: 429, code: "GUEST_RATE_LIMITED", message: "Too many requests. Please try again shortly." },
        429,
        h,
      );
    }
  }
  const nowMs = (deps.now ?? Date.now)();
  const sessionCookie = readCookie(request.headers.get("cookie"), guestSessionCookieName(production));
  const secret = sessionSecretOf(deps.sessionSecret ?? process.env.GUEST_SESSION_SECRET);
  if (guestSecretMissing(secret, production)) {
    // Production without GUEST_SESSION_SECRET: refuse instead of running with unsigned ids.
    return fail(503, "GUEST_SECRET_MISSING", "Guest checkout is not configured.");
  }
  const sid = isValidSessionId(sessionCookie, secret, production) ? sessionCookie : null;
  const legacy = legacyEntriesOf(request, production, nowMs);
  const callBackend = (d: GuestProxyDeps, path: string, init: Parameters<typeof rawCallBackend>[2]) =>
    rawCallBackend(d, path, { ...init, headers: { "x-forwarded-for": ip, ...(init.headers ?? {}) } });
  // An entry with a token (older API, or the pre-session cookie) sends the token; an entry the API listed without one is opened by the
  // browser session id, which the backend checks against its own session table.
  const tokenHeader = (e: GuestEntry): Record<string, string> =>
    e.t ? { [ORDER_TOKEN_HEADER]: e.t } : sid ? { "x-guest-session": sid.split(".")[0] } : {};
  const sessionCall = (id: string, path: string, init: Parameters<typeof rawCallBackend>[2]) =>
    callBackend(deps, `/guest-sessions/${path}`, {
      ...init,
      headers: { "x-guest-session": id.split(".")[0], ...(init.headers ?? {}) },
    });

  /** The orders this browser may open: its server-side session first, then (until the compat date) the pre-session cookie. */
  const loadEntries = async (): Promise<GuestEntry[] | Response> => {
    let fromSession: GuestEntry[] = [];
    if (sid) {
      const up = await sessionCall(sid, "entries", { method: "GET", timeoutMs: JSON_TIMEOUT_MS });
      if (isResponse(up)) return up;
      if (!up.ok || !Array.isArray(up.data))
        return fail(502, "GUEST_SESSION_UNAVAILABLE", "The server could not be reached.");
      fromSession = (up.data as Array<{ orderNumber?: unknown; orderId?: unknown; token?: unknown }>)
        .map((r) => ({ n: String(r.orderNumber), i: String(r.orderId), t: typeof r.token === "string" ? r.token : "" }))
        .filter(isListedEntry);
    }
    return [...fromSession, ...legacy.filter((l) => !fromSession.some((e) => e.n === l.n))].slice(0, MAX_GUEST_ORDERS);
  };

  /** Adds one verified order to the session. "stored" | "rejected" (settled for good) | "deferred" (try again later). */
  const appendToSession = async (
    id: string,
    orderNumber: string,
    token: string,
  ): Promise<"stored" | "rejected" | "deferred"> => {
    const up = await sessionCall(id, "entries", {
      method: "POST",
      body: JSON.stringify({ orderNumber, token }),
      headers: { "content-type": "application/json" },
      timeoutMs: JSON_TIMEOUT_MS,
    });
    if (isResponse(up)) return "deferred";
    if (up.ok) return "stored";
    return [400, 401, 403, 404].includes(up.status) ? "rejected" : "deferred";
  };

  /** Moves the readable pre-session cookie entries into the session (the backend re-verifies every token). true = nothing left to retry. */
  const migrateLegacy = async (id: string): Promise<boolean> => {
    let settled = true;
    for (const l of legacy) if ((await appendToSession(id, l.n, l.t)) === "deferred") settled = false;
    return settled;
  };
  const legacyCleanupCookie = (): string | null =>
    hasLegacyCookie(request, production) ? serializeClearedGuestCookie(production) : null;

  // GET /api/guest/access?orderNumber=X  -> { hasAccess } (presence only, never the token)
  if (method === "GET" && a === "access" && segs.length === 1) {
    const n = url.searchParams.get("orderNumber") ?? "";
    if (!sid && legacy.length === 0) return json({ hasAccess: false }, 200);
    const entries = await loadEntries();
    if (entries instanceof Response) return entries;
    return json({ hasAccess: ORDER_NUMBER.test(n) && findByOrderNumber(entries, n) !== undefined }, 200);
  }

  // POST /api/guest/orders -> create an order; the token goes into the cookie, not into the answer
  if (method === "POST" && a === "orders" && segs.length === 1) {
    const body = await readLimited(request, JSON_LIMIT_BYTES);
    if (!body) return fail(413, "GUEST_BODY_TOO_LARGE", "The request is too large.");
    const up = await callBackend(deps, "/orders", {
      method: "POST",
      body,
      headers: { "content-type": "application/json" },
      timeoutMs: JSON_TIMEOUT_MS,
    });
    if (isResponse(up)) return up;
    const data = up.data as { id?: unknown; orderNumber?: unknown; guestAccessToken?: unknown } | null;
    const cookies: string[] = [];
    let hasGuestAccess = false;
    if (
      up.ok &&
      data &&
      typeof data.id === "string" &&
      typeof data.orderNumber === "string" &&
      typeof data.guestAccessToken === "string"
    ) {
      // The access entry is appended ATOMICALLY on the server under this browser's opaque session id: a second order created at the
      // same moment adds its own entry instead of overwriting this one (no cookie carries the entries any more).
      const id = sid ?? newSessionId(secret);
      if ((await appendToSession(id, data.orderNumber, data.guestAccessToken)) === "stored") {
        hasGuestAccess = true;
        cookies.push(serializeSessionCookie(id, production));
        if (legacy.length > 0 && (await migrateLegacy(id))) {
          const cleared = legacyCleanupCookie();
          if (cleared) cookies.push(cleared);
        }
      } // storage failed: the order exists, the caller is told it has no access in this browser (hasGuestAccess: false)
    }
    const answer =
      up.ok && up.data && typeof up.data === "object"
        ? { ...(stripTokens(up.data) as object), hasGuestAccess }
        : up.data;
    const res = relay({ ...up, data: answer }, cookies[0]);
    for (const extra of cookies.slice(1)) res.headers.append("set-cookie", extra);
    return res;
  }

  // GET /api/guest/orders/:n
  if (method === "GET" && a === "orders" && b && segs.length === 2) {
    if (!ORDER_NUMBER.test(b)) return fail(400, "GUEST_BAD_PATH", "Bad request");
    const entries = await loadEntries();
    if (entries instanceof Response) return entries;
    const e = findByOrderNumber(entries, b);
    if (!e) return noAccess();
    const up = await callBackend(deps, `/orders/${encodeURIComponent(b)}`, {
      method: "GET",
      headers: tokenHeader(e),
      timeoutMs: JSON_TIMEOUT_MS,
    });
    return isResponse(up) ? up : relay(up);
  }

  // POST /api/guest/orders/:n/cancel
  if (method === "POST" && a === "orders" && b && c === "cancel" && segs.length === 3) {
    if (!ORDER_NUMBER.test(b)) return fail(400, "GUEST_BAD_PATH", "Bad request");
    const entries = await loadEntries();
    if (entries instanceof Response) return entries;
    const e = findByOrderNumber(entries, b);
    if (!e) return noAccess();
    const up = await callBackend(deps, `/orders/${encodeURIComponent(b)}/cancel`, {
      method: "POST",
      headers: tokenHeader(e),
      timeoutMs: JSON_TIMEOUT_MS,
    });
    return isResponse(up) ? up : relay(up);
  }

  // POST /api/guest/orders/:n/payment-proof (multipart passes through untouched)
  if (method === "POST" && a === "orders" && b && c === "payment-proof" && segs.length === 3) {
    if (!ORDER_NUMBER.test(b)) return fail(400, "GUEST_BAD_PATH", "Bad request");
    const entries = await loadEntries();
    if (entries instanceof Response) return entries;
    const e = findByOrderNumber(entries, b);
    if (!e) return noAccess();
    const body = await readLimited(request, PROOF_LIMIT_BYTES);
    if (!body) return fail(413, "GUEST_BODY_TOO_LARGE", "The file is too large.");
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data"))
      return fail(415, "GUEST_UNSUPPORTED_MEDIA", "Unsupported content type");
    const up = await callBackend(deps, `/orders/${encodeURIComponent(b)}/payment-proof`, {
      method: "POST",
      body,
      headers: { ...tokenHeader(e), "content-type": contentType },
      timeoutMs: PROOF_TIMEOUT_MS,
    });
    return isResponse(up) ? up : relay(up);
  }

  // POST /api/guest/payments/create-checkout-session  { orderId }
  if (method === "POST" && a === "payments" && b === "create-checkout-session" && segs.length === 2) {
    const raw = await readLimited(request, JSON_LIMIT_BYTES);
    if (!raw) return fail(413, "GUEST_BODY_TOO_LARGE", "The request is too large.");
    let orderId: unknown;
    try {
      orderId = (JSON.parse(new TextDecoder().decode(raw)) as { orderId?: unknown }).orderId;
    } catch {
      return fail(400, "GUEST_BAD_BODY", "Bad request");
    }
    if (typeof orderId !== "string") return fail(400, "GUEST_BAD_BODY", "Bad request");
    const entries = await loadEntries();
    if (entries instanceof Response) return entries;
    const e = findByOrderId(entries, orderId);
    if (!e) return noAccess();
    const up = await callBackend(deps, "/payments/create-checkout-session", {
      method: "POST",
      body: JSON.stringify({ orderId }),
      headers: { ...tokenHeader(e), "content-type": "application/json" },
      timeoutMs: JSON_TIMEOUT_MS,
    });
    return isResponse(up) ? up : relay(up);
  }

  // POST /api/guest/session/import  { entries: [{ orderNumber, token }] }  (one-time move of tokens an older build kept in localStorage)
  // Every entry gets its own verdict, so the browser keeps what is not settled:
  //   imported  the backend accepted the token for that order: it is in the cookie now (re-importing is harmless)
  //   rejected  settled for good: malformed, or the backend answered 400 / 401 / 403 / 404 (the token is not valid for that order)
  //   dropped   settled for good: more than the cookie can hold (only the MAX_GUEST_ORDERS most recent orders keep access)
  //   deferred  NOT settled: 429, 5xx, a timeout, an unreachable backend, an unreadable answer, a cookie that cannot take it: keep it and retry
  if (method === "POST" && a === "session" && b === "import" && segs.length === 2) {
    const raw = await readLimited(request, JSON_LIMIT_BYTES);
    if (!raw) return fail(413, "GUEST_BODY_TOO_LARGE", "The request is too large.");
    let list: unknown;
    try {
      list = (JSON.parse(new TextDecoder().decode(raw)) as { entries?: unknown }).entries;
    } catch {
      return fail(400, "GUEST_BAD_BODY", "Bad request");
    }
    if (!Array.isArray(list)) return fail(400, "GUEST_BAD_BODY", "Bad request");
    type Verdict = "imported" | "rejected" | "dropped" | "deferred";
    const results: Array<{ orderNumber: string; status: Verdict }> = [];
    const considered = list.slice(-MAX_GUEST_ORDERS); // the most recent ones (the list is oldest first)
    for (const item of list.slice(0, Math.max(0, list.length - MAX_GUEST_ORDERS))) {
      const n = (item as { orderNumber?: unknown })?.orderNumber;
      results.push({ orderNumber: typeof n === "string" ? n.slice(0, 128) : "", status: "dropped" });
    }
    const id = sid ?? newSessionId(secret);
    for (const item of considered) {
      const o = item as { orderNumber?: unknown; token?: unknown };
      const orderNumber = typeof o?.orderNumber === "string" ? o.orderNumber : "";
      if (typeof o?.token !== "string" || !ORDER_NUMBER.test(orderNumber)) {
        results.push({ orderNumber: orderNumber.slice(0, 128), status: "rejected" });
        continue;
      }
      // The backend verifies the token for that order before storing it: nothing unverified is kept.
      const verdict = await appendToSession(id, orderNumber, o.token);
      results.push({ orderNumber, status: verdict === "stored" ? "imported" : verdict });
    }
    const imported = results.filter((r) => r.status === "imported").length;
    const h = new Headers();
    if (imported > 0) {
      h.append("set-cookie", serializeSessionCookie(id, production));
      if (legacy.length > 0 && (await migrateLegacy(id))) {
        const cleared = legacyCleanupCookie();
        if (cleared) h.append("set-cookie", cleared);
      }
    }
    return json({ imported, results }, 200, h);
  }

  // POST /api/guest/session/ensure -> the browser gets its opaque session cookie if it has none (nothing is stored on the server yet)
  if (method === "POST" && a === "session" && b === "ensure" && segs.length === 2) {
    const h = new Headers();
    if (!sid) h.append("set-cookie", serializeSessionCookie(newSessionId(secret), production));
    return json({ ok: true }, 200, h);
  }

  // POST /api/guest/session/clear  { orderNumber? }  -> forget one order (or all) in this browser; no token is sent or returned
  if (method === "POST" && a === "session" && b === "clear" && segs.length === 2) {
    const raw = await readLimited(request, 10_000);
    if (!raw) return fail(413, "GUEST_BODY_TOO_LARGE", "The request is too large.");
    let orderNumber: string | undefined;
    if (raw.byteLength > 0) {
      try {
        const n = (JSON.parse(new TextDecoder().decode(raw)) as { orderNumber?: unknown }).orderNumber;
        if (n !== undefined) {
          if (typeof n !== "string" || !ORDER_NUMBER.test(n)) return fail(400, "GUEST_BAD_BODY", "Bad request");
          orderNumber = n;
        }
      } catch {
        return fail(400, "GUEST_BAD_BODY", "Bad request");
      }
    }
    // The server-side session forgets the order(s); a pre-session cookie, if still present, is rewritten or removed the same way.
    let cleared = 0;
    let remaining = 0;
    const h = new Headers();
    if (sid) {
      const up = await sessionCall(sid, "clear", {
        method: "POST",
        body: JSON.stringify(orderNumber ? { orderNumber } : {}),
        headers: { "content-type": "application/json" },
        timeoutMs: JSON_TIMEOUT_MS,
      });
      if (isResponse(up)) return up;
      if (!up.ok) return fail(502, "GUEST_SESSION_UNAVAILABLE", "The server could not be reached.");
      cleared += Number((up.data as { cleared?: unknown } | null)?.cleared ?? 0) || 0;
      remaining += Number((up.data as { remaining?: unknown } | null)?.remaining ?? 0) || 0;
      if (!orderNumber) h.append("set-cookie", serializeClearedSessionCookie(production));
    }
    if (hasLegacyCookie(request, production)) {
      const remainingLegacy = withoutEntry(legacy, orderNumber);
      cleared += legacy.length - remainingLegacy.length;
      remaining += remainingLegacy.length;
      h.append(
        "set-cookie",
        remainingLegacy.length > 0
          ? serializeGuestCookie(remainingLegacy, production)
          : serializeClearedGuestCookie(production),
      );
    }
    return json({ cleared, remaining }, 200, h);
  }

  return fail(404, "GUEST_ROUTE_NOT_FOUND", "Not found");
}
