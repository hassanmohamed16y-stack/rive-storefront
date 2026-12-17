/**
 * Meta (Facebook/Instagram) Pixel. Loads only when the owner put a Pixel ID in the
 * dashboard. Every call is a no-op when the pixel is off or blocked by the browser.
 */

import { readConsent } from "./consent";

type Fbq = ((...args: unknown[]) => void) & { queue?: unknown[] };

declare global {
  interface Window {
    fbq?: Fbq;
  }
}

/** A Pixel ID is the plain number from Events Manager; anything else is ignored. */
export function validPixelId(id: string | null | undefined): string | null {
  const v = (id ?? "").trim();
  return /^\d{10,20}$/.test(v) ? v : null;
}

/** Sends one standard event (PageView, ViewContent, AddToCart, InitiateCheckout, Purchase). */
export function track(event: string, params?: Record<string, unknown>, eventId?: string): void {
  if (typeof window === "undefined" || typeof window.fbq !== "function") return;
  // Consent is checked here, at the moment of sending: the pixel script may still be loaded after the visitor
  // withdrew consent (removing the script does not unload window.fbq), so no event may rely on the loader alone.
  if (readConsent() !== "granted") return;
  try {
    if (eventId) window.fbq("track", event, params ?? {}, { eventID: eventId });
    else window.fbq("track", event, params ?? {});
  } catch {
    // The ads pixel must never break the store.
  }
}

/** Purchase is sent once per order, even when the success page is opened again. */
export function trackPurchaseOnce(orderNumber: string, valueEgp: number): void {
  if (typeof window === "undefined" || readConsent() !== "granted") return;
  const key = `rive_px_purchase_${orderNumber}`;
  try {
    if (window.localStorage.getItem(key)) return;
  } catch {
    // storage blocked: still send it once for this page view
  }
  if (typeof window.fbq !== "function") return;
  // Same id the server-side Conversions API uses (`purchase-<orderNumber>`), so Meta counts the sale once.
  track("Purchase", { value: valueEgp, currency: "EGP", content_type: "product" }, `purchase-${orderNumber}`);
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // ignore
  }
}

/**
 * P3-7 / S4-5: an order that is not paid yet (COD, transfer awaiting confirmation, card not completed) is not a
 * purchase. It is reported once as the custom event "OrderPlaced"; Purchase is sent only when payment is confirmed.
 */
export function trackOrderPlacedOnce(orderNumber: string): void {
  if (typeof window === "undefined" || readConsent() !== "granted") return;
  const key = `rive_px_placed_${orderNumber}`;
  try {
    if (window.localStorage.getItem(key)) return;
  } catch {
    // storage blocked: still send it once for this page view
  }
  if (typeof window.fbq !== "function") return;
  try {
    window.fbq("trackCustom", "OrderPlaced", {}, { eventID: `placed-${orderNumber}` });
  } catch {
    // The ads pixel must never break the store.
  }
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // ignore
  }
}
