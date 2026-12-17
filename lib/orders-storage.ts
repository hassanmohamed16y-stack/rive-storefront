/**
 * Guest order storage.
 *
 * - The guest order access tokens are NOT stored here any more: they live in an HttpOnly cookie handled by the storefront's
 *   server (lib/guest-session.ts, lib/guest-proxy.ts, F-06). Only the one-time migration of an older build's localStorage
 *   entries remains (below).
 * - sessionStorage: the idempotency key for the in-flight checkout attempt together with a hash
 *   (fingerprint) of the order it was made for. Reused for the same order (retries, double clicks),
 *   replaced when the order changes, cleared after success. No order details are stored.
 */

import { generateSecureUuid } from "@/lib/secure-id";

export const ORDERS_STORAGE_KEY = "rive-orders-v1";
export const IDEMPOTENCY_STORAGE_KEY = "rive-checkout-idempotency-key";

/**
 * What an older build kept in localStorage: the order access tokens, readable by any script on the page (F-06). The current
 * build never writes this key. It is only READ, once, to move the tokens into the HttpOnly cookie (lib/guest-legacy.ts), and
 * then removed.
 */
export interface LegacyStoredOrder {
  orderNumber: string;
  guestAccessToken: string;
}

function isLegacyOrder(value: unknown): value is LegacyStoredOrder {
  if (typeof value !== "object" || value === null) return false;
  const order = value as Record<string, unknown>;
  return (
    typeof order.orderNumber === "string" &&
    order.orderNumber.length > 0 &&
    typeof order.guestAccessToken === "string" &&
    order.guestAccessToken.length > 0
  );
}

/** The tokens an older build left in this browser. [] on the server, corrupt JSON or storage errors. */
export function loadLegacyStoredOrders(): LegacyStoredOrder[] {
  try {
    if (typeof window === "undefined" || !("localStorage" in window)) return [];
    const raw = window.localStorage.getItem(ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isLegacyOrder) : [];
  } catch {
    return [];
  }
}

/** Rewrites the legacy key with the tokens that are NOT settled yet (the only write to this key a current build ever makes: it never adds a token). */
export function saveLegacyStoredOrders(orders: LegacyStoredOrder[]): void {
  try {
    if (typeof window !== "undefined" && "localStorage" in window)
      window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
  } catch {
    // Storage may be unavailable; the tokens simply stay as they were.
  }
}

/** Remove the legacy key (after its tokens were moved, or when it holds nothing usable). */
export function clearLegacyStoredOrders(): void {
  try {
    if (typeof window !== "undefined" && "localStorage" in window) window.localStorage.removeItem(ORDERS_STORAGE_KEY);
  } catch {
    // Storage may be unavailable; nothing more to do.
  }
}

interface StoredKey {
  key: string;
  /** Fingerprint of the order this key was made for (lib/checkout.ts fingerprintOrder). */
  fingerprint: string;
}

/**
 * Used only while sessionStorage cannot be written, so a retry in the same page still reuses the key.
 * When storage works, storage is the single source of truth (clearing it forgets the key).
 */
let memoryKey: StoredKey | null = null;
let storageFailed = false;

function readStoredKey(): StoredKey | null {
  let raw: string | null;
  try {
    raw = window.sessionStorage.getItem(IDEMPOTENCY_STORAGE_KEY);
  } catch {
    storageFailed = true;
    return memoryKey;
  }
  if (!raw) return storageFailed ? memoryKey : null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as StoredKey).key === "string" &&
      typeof (parsed as StoredKey).fingerprint === "string"
    ) {
      return parsed as StoredKey;
    }
  } catch {
    // damaged data
  }
  return null; // an older format (a bare key) or damaged data: it belongs to no known order
}

/**
 * S5. The idempotency key of the order described by `fingerprint`.
 *
 * - The same order again (a retry after a network failure, a double click, a lost response): the SAME
 *   key, so the backend returns the first order instead of creating a second one.
 * - A different order (the basket, quantities, delivery details, coupon or payment method changed): a
 *   NEW key, so an earlier attempt can never be replayed for changed contents. (The backend also
 *   refuses a key reused for a different order with 409.)
 * - After a confirmed order the key is cleared (clearIdempotencyKey).
 *
 * Throws SecureRandomUnavailableError when no secure random source exists: the caller must not send
 * the order then (S9).
 */
export function getOrCreateIdempotencyKey(fingerprint: string): string {
  const existing = readStoredKey();
  if (existing && existing.fingerprint === fingerprint) return existing.key;
  const record: StoredKey = { key: generateSecureUuid(), fingerprint };
  memoryKey = record;
  try {
    window.sessionStorage.setItem(IDEMPOTENCY_STORAGE_KEY, JSON.stringify(record));
    storageFailed = false;
  } catch {
    // sessionStorage unavailable: the in-memory copy above keeps retries on this page consistent.
    storageFailed = true;
  }
  return record.key;
}

/** Retire the key after the order is confirmed (or the customer starts over). */
export function clearIdempotencyKey(): void {
  memoryKey = null;
  storageFailed = false;
  try {
    window.sessionStorage.removeItem(IDEMPOTENCY_STORAGE_KEY);
  } catch {
    // Fail silently.
  }
}
