/**
 * Pure cart logic, fully separated from the UI.
 *
 * Note: `unitPriceCents` is stored for DISPLAY ONLY. Checkout must always
 * re-fetch authoritative prices from the backend — never trust stored prices.
 */

export const CART_STORAGE_KEY = "rive-cart-v1";
export const MAX_QUANTITY = 50;

export interface CartItem {
  variantId: string;
  productId: string;
  slug: string;
  name: string;
  imageUrl: string;
  size: string | null;
  colorHex: string;
  /** Display-only unit price in piasters. Never used for checkout totals. */
  unitPriceCents: number;
  quantity: number;
  maxStock: number;
}

export interface Cart {
  items: CartItem[];
}

export function emptyCart(): Cart {
  return { items: [] };
}

function clampQuantity(quantity: number, maxStock: number): number {
  const upper = Math.min(Math.max(maxStock, 1), MAX_QUANTITY);
  return Math.min(Math.max(Math.trunc(quantity), 1), upper);
}

/** Add an item. Adding the same variant increases its quantity instead of duplicating. */
export function addItem(cart: Cart, item: Omit<CartItem, "quantity">, quantity = 1): Cart {
  const existing = cart.items.find((i) => i.variantId === item.variantId);
  if (existing) {
    return {
      items: cart.items.map((i) =>
        i.variantId === item.variantId ? { ...i, quantity: clampQuantity(i.quantity + quantity, i.maxStock) } : i,
      ),
    };
  }
  return {
    items: [...cart.items, { ...item, quantity: clampQuantity(quantity, item.maxStock) }],
  };
}

/** Set an item's quantity, clamped to [1, min(maxStock, 50)]. Unknown variants are ignored. */
export function setQuantity(cart: Cart, variantId: string, quantity: number): Cart {
  return {
    items: cart.items.map((i) =>
      i.variantId === variantId ? { ...i, quantity: clampQuantity(quantity, i.maxStock) } : i,
    ),
  };
}

export function removeItem(cart: Cart, variantId: string): Cart {
  return { items: cart.items.filter((i) => i.variantId !== variantId) };
}

export function clear(): Cart {
  return emptyCart();
}

/** Display-only subtotal in piasters. */
export function subtotalCents(cart: Cart): number {
  return cart.items.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0);
}

export function itemCount(cart: Cart): number {
  return cart.items.reduce((count, item) => count + item.quantity, 0);
}

export interface ShippingProgress {
  /** 0–100 */
  percent: number;
  /** Piasters remaining to reach free shipping (0 when reached). */
  remainingCents: number;
  reached: boolean;
}

export function shippingProgress(subtotal: number, freeShippingThreshold: number | null): ShippingProgress {
  if (freeShippingThreshold === null || freeShippingThreshold <= 0) {
    return { percent: 100, remainingCents: 0, reached: true };
  }
  const reached = subtotal >= freeShippingThreshold;
  return {
    percent: reached ? 100 : Math.floor((subtotal / freeShippingThreshold) * 100),
    remainingCents: reached ? 0 : freeShippingThreshold - subtotal,
    reached,
  };
}

export function meetsMinimum(subtotal: number, minimumOrderAmount: number): boolean {
  return subtotal >= minimumOrderAmount;
}

function isCartItem(value: unknown): value is CartItem {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.variantId === "string" &&
    typeof item.productId === "string" &&
    typeof item.slug === "string" &&
    typeof item.name === "string" &&
    typeof item.imageUrl === "string" &&
    (typeof item.size === "string" || item.size === null) &&
    // null = a variant without a colour (see ProductVariant.colorHex); loadCart turns it into "".
    (typeof item.colorHex === "string" || item.colorHex === null) &&
    typeof item.unitPriceCents === "number" &&
    Number.isSafeInteger(item.unitPriceCents) &&
    typeof item.quantity === "number" &&
    Number.isSafeInteger(item.quantity) &&
    item.quantity >= 1 &&
    typeof item.maxStock === "number" &&
    Number.isSafeInteger(item.maxStock)
  );
}

/**
 * Load the cart from localStorage. Safe everywhere: returns an empty cart on
 * the server, on corrupt JSON, or on any storage error.
 */
export function loadCart(): Cart {
  try {
    if (typeof window === "undefined" || !("localStorage" in window)) {
      return emptyCart();
    }
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return emptyCart();
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || !Array.isArray((parsed as { items?: unknown }).items)) {
      return emptyCart();
    }
    const items = (parsed as { items: unknown[] }).items
      .filter(isCartItem)
      .map((item) => ({ ...item, colorHex: (item.colorHex as string | null) ?? "" }));
    return { items };
  } catch {
    return emptyCart();
  }
}

/** Persist the cart to localStorage. No-op on the server or on storage errors. */
export function saveCart(cart: Cart): void {
  try {
    if (typeof window === "undefined" || !("localStorage" in window)) {
      return;
    }
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch {
    // Storage may be unavailable (private mode, quota). Fail silently.
  }
}
