import { describe, expect, it } from "vitest";
import type { Cart } from "../cart";
import {
  buildOrderBody,
  checkoutErrorMessage,
  codAvailability,
  estimateTotals,
  isValidCustomerName,
  isValidEgyptianPhone,
  orderStatusLabel,
  ORDER_STATUS_LABELS,
} from "../checkout";

const cart: Cart = {
  items: [
    {
      variantId: "v1",
      productId: "p1",
      slug: "dress",
      name: "فستان",
      imageUrl: "/img.jpg",
      size: "M",
      colorHex: "#000",
      unitPriceCents: 19999,
      quantity: 2,
      maxStock: 10,
    },
    {
      variantId: "v2",
      productId: "p2",
      slug: "skirt",
      name: "جيبة",
      imageUrl: "/img2.jpg",
      size: null,
      colorHex: "#fff",
      unitPriceCents: 9900,
      quantity: 1,
      maxStock: 5,
    },
  ],
};

const baseValues = {
  customerName: "  سارة أحمد  ",
  customerEmail: " sara@example.com ",
  shippingAddress: " 12 شارع النيل ",
  shippingCity: "القاهرة",
  shippingPhone: " 01012345678 ",
  notes: "",
  couponCode: "",
  paymentMethod: "ONLINE" as const,
};

describe("buildOrderBody", () => {
  it("builds the exact backend body with trimmed fields and cart items", () => {
    const body = buildOrderBody(baseValues, cart, "key-1");
    expect(body).toEqual({
      customerName: "سارة أحمد",
      customerEmail: "sara@example.com",
      shippingAddress: "12 شارع النيل",
      shippingCity: "القاهرة",
      shippingPhone: "01012345678",
      idempotencyKey: "key-1",
      paymentMethod: "ONLINE",
      items: [
        { productVariantId: "v1", quantity: 2 },
        { productVariantId: "v2", quantity: 1 },
      ],
    });
  });

  it("sends adsConsent only when it is exactly true (the cookie-banner agree), never false", () => {
    expect("adsConsent" in buildOrderBody(baseValues, cart, "k")).toBe(false);
    expect("adsConsent" in buildOrderBody({ ...baseValues, adsConsent: false }, cart, "k")).toBe(false);
    expect(buildOrderBody({ ...baseValues, adsConsent: true }, cart, "k").adsConsent).toBe(true);
  });

  it("sends marketingOptIn only when the customer ticked it", () => {
    expect("marketingOptIn" in buildOrderBody(baseValues, cart, "k")).toBe(false);
    expect("marketingOptIn" in buildOrderBody({ ...baseValues, marketingOptIn: false }, cart, "k")).toBe(false);
    expect(buildOrderBody({ ...baseValues, marketingOptIn: true }, cart, "k").marketingOptIn).toBe(true);
  });

  it("omits the email when the customer leaves it empty", () => {
    const body = buildOrderBody({ ...baseValues, customerEmail: "  " }, cart, "k");
    expect("customerEmail" in body).toBe(false);
  });

  it("never includes prices, totals, or any forbidden fields", () => {
    const body = buildOrderBody(baseValues, cart, "key-1");
    const keys = Object.keys(body).sort();
    expect(keys).toEqual(
      [
        "customerName",
        "customerEmail",
        "shippingAddress",
        "shippingCity",
        "shippingPhone",
        "idempotencyKey",
        "paymentMethod",
        "items",
      ].sort(),
    );
    for (const item of body.items) {
      expect(Object.keys(item).sort()).toEqual(["productVariantId", "quantity"]);
    }
  });

  it("omits notes and couponCode when empty, includes them when set", () => {
    const empty = buildOrderBody(baseValues, cart, "k");
    expect("notes" in empty).toBe(false);
    expect("couponCode" in empty).toBe(false);

    const filled = buildOrderBody({ ...baseValues, notes: " توصيل مساءً ", couponCode: " SAVE10 " }, cart, "k");
    expect(filled.notes).toBe("توصيل مساءً");
    expect(filled.couponCode).toBe("SAVE10");
  });
});

describe("isValidEgyptianPhone", () => {
  it.each(["01012345678", "01112345678", "01212345678", "01512345678", "+201012345678", "201012345678", "1012345678"])(
    "accepts %s",
    (phone) => {
      expect(isValidEgyptianPhone(phone)).toBe(true);
    },
  );

  it.each(["01312345678", "0101234567", "010123456789", "abc", ""])("rejects %s", (phone) => {
    expect(isValidEgyptianPhone(phone)).toBe(false);
  });
});

describe("isValidCustomerName", () => {
  it("requires 2-120 characters after trimming", () => {
    expect(isValidCustomerName("س")).toBe(false);
    expect(isValidCustomerName(" سا ")).toBe(true);
    expect(isValidCustomerName("a".repeat(120))).toBe(true);
    expect(isValidCustomerName("a".repeat(121))).toBe(false);
  });
});

describe("estimateTotals", () => {
  it("adds zone fee and COD fee for COD orders below the free-shipping threshold", () => {
    const totals = estimateTotals({
      subtotalCents: 30000,
      discountCents: 5000,
      zoneFeeCents: 4000,
      freeShippingThresholdCents: 50000,
      codFeeCents: 1500,
      paymentMethod: "COD",
    });
    expect(totals).toEqual({
      subtotal: 30000,
      discount: 5000,
      shippingFee: 4000,
      codFee: 1500,
      total: 30500,
    });
  });

  it("gives free shipping at the threshold and no COD fee for ONLINE", () => {
    const totals = estimateTotals({
      subtotalCents: 50000,
      discountCents: 0,
      zoneFeeCents: 4000,
      freeShippingThresholdCents: 50000,
      codFeeCents: 1500,
      paymentMethod: "ONLINE",
    });
    expect(totals.shippingFee).toBe(0);
    expect(totals.codFee).toBe(0);
    expect(totals.total).toBe(50000);
  });

  it("clamps the discount to the subtotal and handles no selected zone", () => {
    const totals = estimateTotals({
      subtotalCents: 1000,
      discountCents: 99999,
      zoneFeeCents: null,
      freeShippingThresholdCents: 0,
      codFeeCents: 0,
      paymentMethod: "ONLINE",
    });
    expect(totals.discount).toBe(1000);
    expect(totals.shippingFee).toBe(0);
    expect(totals.total).toBe(0);
  });
});

describe("codAvailability", () => {
  it("is hidden when COD is disabled in settings", () => {
    expect(codAvailability({ codEnabled: false, codTotalCents: 100, codMaxAmountCents: null })).toEqual({
      visible: false,
      enabled: false,
      reason: null,
    });
  });

  it("is enabled with no limit (codMaxAmount null)", () => {
    expect(
      codAvailability({
        codEnabled: true,
        codTotalCents: 10_000_000,
        codMaxAmountCents: null,
      }),
    ).toEqual({ visible: true, enabled: true, reason: null });
  });

  it("is disabled with an Arabic reason when the total exceeds the limit", () => {
    const result = codAvailability({
      codEnabled: true,
      codTotalCents: 50001,
      codMaxAmountCents: 50000,
    });
    expect(result.visible).toBe(true);
    expect(result.enabled).toBe(false);
    expect(result.reason).toMatch(/الدفع عند الاستلام/);
  });

  it("stays enabled when the total equals the limit exactly", () => {
    const result = codAvailability({
      codEnabled: true,
      codTotalCents: 50000,
      codMaxAmountCents: 50000,
    });
    expect(result.enabled).toBe(true);
  });
});

describe("orderStatusLabel", () => {
  it("translates every order status to Arabic", () => {
    for (const [status, label] of Object.entries(ORDER_STATUS_LABELS)) {
      expect(orderStatusLabel(status)).toBe(label);
      expect(label).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it("falls back to the raw value for unknown statuses", () => {
    expect(orderStatusLabel("UNKNOWN")).toBe("UNKNOWN");
  });
});

describe("checkoutErrorMessage", () => {
  it("returns a rate-limit message for 429", () => {
    expect(checkoutErrorMessage(429, "Too Many Requests")).toMatch(/انتظري/);
  });

  it("returns a timeout message for 408", () => {
    expect(checkoutErrorMessage(408, "timeout")).toMatch(/مهلة الاتصال/);
  });

  it("returns a server error message for 5xx", () => {
    expect(checkoutErrorMessage(500, "oops")).toMatch(/الخادم/);
  });

  it("returns unauthorized / not found messages", () => {
    expect(checkoutErrorMessage(403, "")).toBe("غير مصرح بالوصول لهذا الطلب.");
    expect(checkoutErrorMessage(404, "")).toBe("الطلب غير موجود.");
  });

  it("passes through backend validation messages for 400", () => {
    expect(checkoutErrorMessage(400, "الكمية المطلوبة غير متوفرة")).toBe("الكمية المطلوبة غير متوفرة");
  });

  it("falls back to a generic Arabic message when the body has no message", () => {
    expect(checkoutErrorMessage(400, "")).toMatch(/تعذر إتمام الطلب/);
  });
});
