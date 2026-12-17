/**
 * Pure checkout logic, separated from the UI.
 *
 * All amounts here are display-only estimates in piasters; the backend
 * response from POST /orders is the single source of truth for prices.
 */

import { MESSAGES, pickMessage } from "@/lib/messages";
import { sha256Hex } from "@/lib/sha256";
import type { Cart } from "./cart";
import type { CreateOrderBody, OrderStatus, PaymentMethod } from "./types";
import type { Utm } from "./utm";

/** Egyptian mobile numbers. */
export const EGYPTIAN_PHONE_PATTERN = /^(\+?20|0)?1[0125]\d{8}$/;

export const NOTES_MAX_LENGTH = 500;

export function isValidEgyptianPhone(phone: string): boolean {
  return EGYPTIAN_PHONE_PATTERN.test(phone.trim());
}

export function isValidCustomerName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length >= 2 && trimmed.length <= 120;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export interface OrderFormValues {
  customerName: string;
  customerEmail: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPhone: string;
  notes: string;
  couponCode: string;
  paymentMethod: PaymentMethod;
  /** Marketing consent; only sent when the customer ticked the box. */
  marketingOptIn?: boolean;
  /** Ads-measurement consent (the cookie banner "agree"); only sent when true. */
  adsConsent?: boolean;
}

/**
 * Build the exact POST /orders body. Only the fields the backend accepts are
 * included — never any prices, totals, or extra fields (the backend rejects
 * unknown fields). Optional fields are omitted entirely when empty.
 */
export function buildOrderBody(
  values: OrderFormValues,
  cart: Cart,
  idempotencyKey: string,
  utm?: Utm | null,
): CreateOrderBody {
  const body: CreateOrderBody = {
    customerName: values.customerName.trim(),
    shippingAddress: values.shippingAddress.trim(),
    shippingCity: values.shippingCity,
    shippingPhone: values.shippingPhone.trim(),
    idempotencyKey,
    paymentMethod: values.paymentMethod,
    items: cart.items.map((item) => ({
      productVariantId: item.variantId,
      quantity: item.quantity,
    })),
  };
  const email = values.customerEmail.trim();
  if (email) body.customerEmail = email;
  const notes = values.notes.trim();
  if (notes) body.notes = notes;
  const couponCode = values.couponCode.trim();
  if (couponCode) body.couponCode = couponCode;
  if (values.marketingOptIn === true) body.marketingOptIn = true;
  if (values.adsConsent === true) body.adsConsent = true;
  if (utm?.utmSource) body.utmSource = utm.utmSource;
  if (utm?.utmMedium) body.utmMedium = utm.utmMedium;
  if (utm?.utmCampaign) body.utmCampaign = utm.utmCampaign;
  if (utm?.utmContent) body.utmContent = utm.utmContent;
  return body;
}

export interface CheckoutTotals {
  /** Piasters. */
  subtotal: number;
  /** Piasters. */
  discount: number;
  /** Piasters. */
  shippingFee: number;
  /** Piasters. */
  codFee: number;
  /** Piasters. */
  total: number;
}

/**
 * Display-only totals estimate. Shipping is free when the subtotal after the
 * discount reaches the free-shipping threshold; COD fee only applies for COD orders.
 * The authoritative totals always come from the POST /orders response.
 */
export function estimateTotals(params: {
  subtotalCents: number;
  discountCents: number;
  zoneFeeCents: number | null;
  freeShippingThresholdCents: number | null;
  codFeeCents: number;
  paymentMethod: PaymentMethod;
}): CheckoutTotals {
  const { subtotalCents, discountCents, zoneFeeCents, freeShippingThresholdCents, codFeeCents, paymentMethod } = params;
  const discount = Math.min(Math.max(discountCents, 0), subtotalCents);
  // Same rule as the backend (OrdersService.create): the threshold is checked AFTER the discount,
  // otherwise the store promises free shipping and the order is then charged for it.
  const freeShipping =
    freeShippingThresholdCents !== null &&
    freeShippingThresholdCents > 0 &&
    subtotalCents - discount >= freeShippingThresholdCents;
  const shippingFee = freeShipping ? 0 : (zoneFeeCents ?? 0);
  const codFee = paymentMethod === "COD" ? codFeeCents : 0;
  return {
    subtotal: subtotalCents,
    discount,
    shippingFee,
    codFee,
    total: subtotalCents - discount + shippingFee + codFee,
  };
}

export interface CodAvailability {
  /** Whether the COD option should be rendered at all. */
  visible: boolean;
  /** Whether the COD option can be selected. */
  enabled: boolean;
  /** Arabic reason shown when COD is visible but disabled. */
  reason: string | null;
}

/**
 * COD is visible only when enabled in settings, and is disabled (with a
 * message) when the COD total exceeds `codMaxAmountCents` (null = no limit).
 */
export function codAvailability(params: {
  codEnabled: boolean;
  /**
   * Estimated COD order total in piasters WITHOUT the COD fee: the backend compares
   * subtotal - discount + shipping to codMaxAmount and adds the fee afterwards.
   */
  codTotalCents: number;
  codMaxAmountCents: number | null;
}): CodAvailability {
  const { codEnabled, codTotalCents, codMaxAmountCents } = params;
  if (!codEnabled) {
    return { visible: false, enabled: false, reason: null };
  }
  if (codMaxAmountCents !== null && codTotalCents > codMaxAmountCents) {
    return {
      visible: true,
      enabled: false,
      reason: "الدفع عند الاستلام غير متاح للطلبات التي يتجاوز إجماليها الحد المسموح",
    };
  }
  return { visible: true, enabled: true, reason: null };
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: "قيد المراجعة",
  CONFIRMED: "تم التأكيد",
  PROCESSING: "قيد التجهيز",
  PAID: "مدفوع",
  SHIPPED: "تم الشحن",
  DELIVERED: "تم التسليم",
  CANCELLED: "ملغي",
  REFUNDED: "تم الاسترداد",
  EXPIRED: "منتهي",
};

export function orderStatusLabel(status: string | null | undefined): string {
  if (!status) return "";
  return ORDER_STATUS_LABELS[status as OrderStatus] ?? status;
}

/**
 * Human-friendly Arabic message for a failed checkout request.
 * Backend validation errors (stock, coupon, city, minimum order…) arrive as
 * Arabic-ready messages in the response body and are shown as-is.
 */
/** Code of the backend's 409 for an idempotency key that was used for a different order (B2). */
export const IDEMPOTENCY_KEY_CONFLICT = "IDEMPOTENCY_KEY_CONFLICT";

export function checkoutErrorMessage(status: number, message: string, code?: string): string {
  if (status === 409) {
    // A conflict never shows the server's English text. For an idempotency conflict the customer is told
    // to check the earlier order first; nothing is retried automatically and no new key is made here.
    return pickMessage(code === IDEMPOTENCY_KEY_CONFLICT ? MESSAGES.idempotencyConflict : MESSAGES.conflictGeneric);
  }
  if (status === 429) {
    return "تم إرسال طلبات كثيرة خلال وقت قصير. من فضلك انتظري دقيقة ثم حاولي مرة أخرى.";
  }
  if (status === 408) {
    return "انتهت مهلة الاتصال بالخادم. تأكدي من اتصالك بالإنترنت وحاولي مرة أخرى.";
  }
  if (status >= 500) {
    return "حدث خطأ غير متوقع في الخادم. حاولي مرة أخرى بعد قليل.";
  }
  if (status === 401 || status === 403) {
    return "غير مصرح بالوصول لهذا الطلب.";
  }
  if (status === 404) {
    return "الطلب غير موجود.";
  }
  // 400-level validation errors: the backend message explains the problem
  // (stock, coupon, city, minimum order amount…).
  return message || "تعذر إتمام الطلب. راجعي البيانات وحاولي مرة أخرى.";
}

/**
 * S5. A fingerprint of the order the customer is about to send: same basket, quantities, delivery
 * details, coupon and payment method give the same value, any change gives another. It is a SHA-256 of
 * a canonical form, so the details themselves are never written to browser storage. UTM attribution and
 * the key itself are not part of it. The idempotency key is tied to this value (orders-storage.ts).
 */
export function fingerprintOrder(values: OrderFormValues, cart: Cart): string {
  const lines = cart.items
    .map((item) => [item.variantId, item.quantity] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const canonical = JSON.stringify({
    items: lines,
    name: values.customerName.trim(),
    email: values.customerEmail.trim().toLowerCase(),
    address: values.shippingAddress.trim(),
    city: values.shippingCity,
    phone: values.shippingPhone.replace(/[\s-]/g, ""),
    notes: values.notes.trim(),
    coupon: values.couponCode.trim().toUpperCase(),
    method: values.paymentMethod,
    marketing: values.marketingOptIn === true,
  });
  return sha256Hex(canonical);
}

/** The ways a customer can pay, in the order they are shown at checkout. */
export interface PaymentOptions {
  card: boolean;
  instapay: boolean;
  vodafoneCash: boolean;
}

/** Backend code for a card order refused because card payment is not available. */
export const CARD_PAYMENT_UNAVAILABLE = "CARD_PAYMENT_UNAVAILABLE";

/**
 * Card is offered only when the dashboard switch is on AND the backend says card payment is
 * available (its server-side gate). A missing value on either side means "not offered".
 * This only decides what is shown: the backend refuses a card order on its own.
 */
export function paymentOptionsFrom(settings: {
  cardPaymentEnabled?: boolean;
  cardPaymentAvailable?: boolean;
  instapayEnabled?: boolean;
  instapayAddress?: string | null;
  vodafoneCashEnabled?: boolean;
  vodafoneCashNumber?: string | null;
}): PaymentOptions {
  return {
    card: settings.cardPaymentEnabled === true && settings.cardPaymentAvailable === true,
    instapay: settings.instapayEnabled === true && Boolean(settings.instapayAddress?.trim()),
    vodafoneCash: settings.vodafoneCashEnabled === true && Boolean(settings.vodafoneCashNumber?.trim()),
  };
}

export const isTransferMethod = (method: string | null | undefined): method is "INSTAPAY" | "VODAFONE_CASH" =>
  method === "INSTAPAY" || method === "VODAFONE_CASH";

/** First method to pre-select: cash on delivery, then the transfers, then card (cash on delivery comes first and clear). */
export function defaultPaymentMethod(options: PaymentOptions, codUsable: boolean): PaymentMethod | null {
  if (codUsable) return "COD";
  if (options.instapay) return "INSTAPAY";
  if (options.vodafoneCash) return "VODAFONE_CASH";
  if (options.card) return "ONLINE";
  return null;
}
