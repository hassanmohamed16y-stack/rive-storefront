/**
 * The coupon code typed in the cart is kept for the checkout page of the same tab (sessionStorage, gone when the tab closes).
 * Only the CODE is kept, never an amount: the checkout validates it again and the backend decides the discount.
 */
export const COUPON_STORAGE_KEY = "rive-coupon-v1";
const CODE = /^[A-Za-z0-9_-]{1,40}$/;

export function isValidCouponCode(code: string): boolean {
  return CODE.test(code);
}

export function loadStoredCoupon(storage: Pick<Storage, "getItem"> | undefined = safeSession()): string {
  try {
    const raw = storage?.getItem(COUPON_STORAGE_KEY) ?? "";
    return isValidCouponCode(raw) ? raw : "";
  } catch {
    return "";
  }
}

export function saveStoredCoupon(
  code: string,
  storage: Pick<Storage, "setItem" | "removeItem"> | undefined = safeSession(),
): void {
  try {
    if (code && isValidCouponCode(code)) storage?.setItem(COUPON_STORAGE_KEY, code);
    else storage?.removeItem(COUPON_STORAGE_KEY);
  } catch {
    /* storage unavailable (private mode): the coupon just is not carried over */
  }
}

function safeSession(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}
