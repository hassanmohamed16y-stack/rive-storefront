import { createHmac, timingSafeEqual } from "node:crypto";
/**
 * F-06. The guest order access tokens live ONLY in an HttpOnly cookie that the storefront's own server (app/api/guest) reads
 * and writes. Browser JavaScript never sees a token: not in localStorage, not in a response body, not in a URL.
 *
 * The cookie holds the access entries of the orders placed from this browser, newest first, at most MAX_GUEST_ORDERS:
 *   base64url(JSON({ v: 1, e: [{ n: orderNumber, i: orderId, t: token }, ...] }))
 * It is HttpOnly (script cannot read it), Secure in production (sent over HTTPS only; the `__Host-` prefix then also forbids a
 * Domain and any other path), SameSite=Strict (never sent on a cross-site request) and lives 30 days. Editing it by hand
 * only breaks the editor's own access: the backend validates every token.
 */
export const MAX_GUEST_ORDERS = 10;
export const GUEST_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export interface GuestEntry {
  n: string; // order number
  i: string; // order id (the payment endpoint addresses an order by id)
  t: string; // access token
}

const SAFE = /^[A-Za-z0-9_.:-]{1,128}$/;
const TOKEN = /^[A-Za-z0-9_.~+/=-]{8,512}$/;

export function guestCookieName(production: boolean): string {
  return production ? "__Host-rive_guest" : "rive_guest";
}

export function isGuestEntry(v: unknown): v is GuestEntry {
  if (typeof v !== "object" || v === null) return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e.n === "string" &&
    SAFE.test(e.n) &&
    typeof e.i === "string" &&
    SAFE.test(e.i) &&
    typeof e.t === "string" &&
    TOKEN.test(e.t)
  );
}

/**
 * An entry the API lists for a browser session. Newer API versions keep only a hash of each order token, so the list carries no token
 * (`t` is ""): the order is then opened with the session id itself. An older API still returns the token.
 */
export function isListedEntry(v: unknown): v is GuestEntry {
  if (isGuestEntry(v)) return true;
  if (typeof v !== "object" || v === null) return false;
  const e = v as Record<string, unknown>;
  return typeof e.n === "string" && SAFE.test(e.n) && typeof e.i === "string" && SAFE.test(e.i) && e.t === "";
}

/** Read one cookie value out of a Cookie request header. */
export function readCookie(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
  }
  return null;
}

/** Decode the cookie value into entries. Anything malformed or oversized is "no entries", never an exception. */
export function decodeGuestCookie(value: string | null | undefined): GuestEntry[] {
  if (!value || value.length > 4000) return [];
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (typeof parsed !== "object" || parsed === null || (parsed as { v?: unknown }).v !== 1) return [];
    const list = (parsed as { e?: unknown }).e;
    if (!Array.isArray(list)) return [];
    return list.filter(isGuestEntry).slice(0, MAX_GUEST_ORDERS);
  } catch {
    return [];
  }
}

export function encodeGuestCookie(entries: GuestEntry[]): string {
  return Buffer.from(JSON.stringify({ v: 1, e: entries.slice(0, MAX_GUEST_ORDERS) }), "utf8").toString("base64url");
}

/** The entry is added (or replaced) at the front; the oldest entries beyond the limit fall off. */
export function withEntry(entries: GuestEntry[], entry: GuestEntry): GuestEntry[] {
  return [entry, ...entries.filter((e) => e.n !== entry.n)].slice(0, MAX_GUEST_ORDERS);
}

export function findByOrderNumber(entries: GuestEntry[], orderNumber: string): GuestEntry | undefined {
  return entries.find((e) => e.n === orderNumber);
}

export function findByOrderId(entries: GuestEntry[], orderId: string): GuestEntry | undefined {
  return entries.find((e) => e.i === orderId);
}

/** The Set-Cookie header that stores `entries`. */
export function serializeGuestCookie(entries: GuestEntry[], production: boolean): string {
  const attrs = [
    `${guestCookieName(production)}=${encodeGuestCookie(entries)}`,
    "Path=/",
    `Max-Age=${GUEST_COOKIE_MAX_AGE_SECONDS}`,
    "HttpOnly",
    "SameSite=Strict",
  ];
  if (production) attrs.push("Secure");
  return attrs.join("; ");
}

/** True when `entry` survives a round trip through the cookie (its values are valid and the cookie stays small enough). */
export function isStorable(entries: GuestEntry[], entry: GuestEntry): boolean {
  const encoded = encodeGuestCookie(entries);
  return encoded.length <= 3800 && decodeGuestCookie(encoded).some((e) => e.n === entry.n && e.t === entry.t);
}

/** The Set-Cookie header that removes the cookie: same name, Path and flags as when it was set (otherwise a browser keeps it). */
export function serializeClearedGuestCookie(production: boolean): string {
  const attrs = [
    `${guestCookieName(production)}=`,
    "Path=/",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    "HttpOnly",
    "SameSite=Strict",
  ];
  if (production) attrs.push("Secure");
  return attrs.join("; ");
}

/** The cookie without one order (or without any order when no number is given). */
export function withoutEntry(entries: GuestEntry[], orderNumber?: string): GuestEntry[] {
  return orderNumber ? entries.filter((e) => e.n !== orderNumber) : [];
}

/* ------------------------------------------------------------------------------------------------------------------------------
 * RIV-REV-090. The browser now holds ONLY an opaque random session id (HttpOnly cookie); the order access entries live in the
 * backend (GuestSessionEntry), appended atomically, bounded to MAX_GUEST_ORDERS and expiring after 30 days. Two orders placed from
 * one browser at the same moment can no longer overwrite each other's cookie, because no cookie carries the entries any more.
 *
 * COMPATIBILITY: the previous cookie (`rive_guest`, entries inside the cookie) is still READ until LEGACY_GUEST_COOKIE_COMPAT_UNTIL so
 * orders placed before the release stay reachable; it is migrated into the session (each token verified by the backend) the next time
 * the browser places or imports an order, and removed once migrated. After that date it is ignored and cleared.
 * ---------------------------------------------------------------------------------------------------------------------------- */
export const LEGACY_GUEST_COOKIE_COMPAT_UNTIL = Date.UTC(2027, 2, 1); // 2027-03-01: beyond the 30-day lifetime of the last legacy cookie issued
const RAW_SESSION_ID = /^[A-Za-z0-9_-]{43}$/;
const SIGNED_SESSION_ID = /^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/;
export const MIN_SESSION_SECRET_LENGTH = 32;

export const guestSessionCookieName = (production: boolean): string => (production ? "__Host-rive_gsid" : "rive_gsid");

/** The configured signing secret, or null (unsigned mode, as before A2) when it is missing or too short. */
export function sessionSecretOf(value: string | undefined | null): string | null {
  return typeof value === "string" && value.length >= MIN_SESSION_SECRET_LENGTH ? value : null;
}

const mac = (raw: string, secret: string): string =>
  createHmac("sha256", secret).update(`rive-guest-session:${raw}`).digest("base64url");

/**
 * A valid session id.
 * - With a secret: ONLY `<random>.<hmac>`; an unsigned, forged, planted or edited id fails the check without any backend call.
 * - Without a secret: the plain 43-character id, but only outside production (development / tests). In production a missing secret
 *   is a configuration error and the gateway refuses (see `guestSecretMissing`), so an id is never accepted unsigned there.
 */
export function isValidSessionId(
  v: string | null | undefined,
  secret: string | null = null,
  production = false,
): v is string {
  if (typeof v !== "string") return false;
  if (!secret) return !production && RAW_SESSION_ID.test(v);
  if (!SIGNED_SESSION_ID.test(v)) return false;
  const [raw, given] = v.split(".");
  const want = Buffer.from(mac(raw, secret));
  const got = Buffer.from(given);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** True when production has no usable signing secret: every guest route must then refuse. */
export const guestSecretMissing = (secret: string | null, production: boolean): boolean => production && !secret;

/** 32 random bytes, base64url (43 chars): not guessable; signed with the secret when there is one. The backend stores only the SHA-256. */
export function newSessionId(secret: string | null = null): string {
  const raw = Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  return secret ? `${raw}.${mac(raw, secret)}` : raw;
}

const sessionAttrs = (production: boolean, maxAge: number): string[] => {
  const a = ["Path=/", `Max-Age=${maxAge}`, "HttpOnly", "SameSite=Strict"];
  if (maxAge === 0) a.push("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
  if (production) a.push("Secure");
  return a;
};
/** Set-Cookie for the session id: HttpOnly, SameSite=Strict, Secure + __Host- in production, 30 days. */
export const serializeSessionCookie = (id: string, production: boolean): string =>
  [`${guestSessionCookieName(production)}=${id}`, ...sessionAttrs(production, GUEST_COOKIE_MAX_AGE_SECONDS)].join("; ");
export const serializeClearedSessionCookie = (production: boolean): string =>
  [`${guestSessionCookieName(production)}=`, ...sessionAttrs(production, 0)].join("; ");
