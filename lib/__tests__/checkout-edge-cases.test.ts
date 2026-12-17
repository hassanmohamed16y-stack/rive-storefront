import { describe, expect, it } from "vitest";
import {
  buildOrderBody,
  checkoutErrorMessage,
  codAvailability,
  defaultPaymentMethod,
  estimateTotals,
  isTransferMethod,
  isValidCustomerName,
  isValidEgyptianPhone,
  isValidEmail,
  orderStatusLabel,
  paymentOptionsFrom,
  type OrderFormValues,
} from "../checkout";

const cart = {
  items: [
    { variantId: "v1", quantity: 2 },
    { variantId: "v2", quantity: 1 },
  ],
} as never;
const values: OrderFormValues = {
  customerName: "  Sara Ali  ",
  customerEmail: "",
  shippingAddress: " 5 Nile St ",
  shippingCity: "Cairo",
  shippingPhone: " 01012345678 ",
  notes: "   ",
  couponCode: "",
  paymentMethod: "COD",
};

describe("isValidEgyptianPhone", () => {
  it.each([
    "01012345678",
    "01112345678",
    "01212345678",
    "01512345678",
    "+201012345678",
    "201012345678",
    "1012345678",
    " 01012345678 ",
  ])("accepts %j", (p) => expect(isValidEgyptianPhone(p)).toBe(true));
  it.each([
    "01312345678",
    "01412345678",
    "0101234567",
    "010123456789",
    "02012345678",
    "",
    "abc",
    "0101234567a",
    "+20 101 234 5678",
    "٠١٠١٢٣٤٥٦٧٨",
    "01012345678\n01012345678",
  ])("rejects %j", (p) => expect(isValidEgyptianPhone(p)).toBe(false));
});

describe("isValidCustomerName", () => {
  it("enforces 2..120 trimmed characters", () => {
    expect(isValidCustomerName("A")).toBe(false);
    expect(isValidCustomerName(" A ")).toBe(false);
    expect(isValidCustomerName("Al")).toBe(true);
    expect(isValidCustomerName("س".repeat(120))).toBe(true);
    expect(isValidCustomerName("س".repeat(121))).toBe(false);
    expect(isValidCustomerName("   ")).toBe(false);
  });
});

describe("isValidEmail", () => {
  it.each(["a@b.co", " a@b.co ", "first.last+tag@sub.example.com"])("accepts %j", (e) =>
    expect(isValidEmail(e)).toBe(true),
  );
  it.each(["", "a", "a@b", "@b.co", "a@.co", "a b@c.co", "a@b .co"])("rejects %j", (e) =>
    expect(isValidEmail(e)).toBe(false),
  );
});

describe("buildOrderBody", () => {
  it("trims text, maps cart lines and omits empty optional fields", () => {
    const body = buildOrderBody(values, cart, "key-1");
    expect(body).toEqual({
      customerName: "Sara Ali",
      shippingAddress: "5 Nile St",
      shippingCity: "Cairo",
      shippingPhone: "01012345678",
      idempotencyKey: "key-1",
      paymentMethod: "COD",
      items: [
        { productVariantId: "v1", quantity: 2 },
        { productVariantId: "v2", quantity: 1 },
      ],
    });
  });

  it("never sends prices or totals (the server is the source of truth)", () => {
    const body = buildOrderBody(
      values,
      { items: [{ variantId: "v", quantity: 1, price: 1, unitPrice: 1 }] } as never,
      "k",
    ) as unknown as Record<string, unknown>;
    expect(Object.keys(body).join()).not.toMatch(/price|total|fee|discount/i);
    expect(JSON.stringify(body.items)).not.toMatch(/price/i);
  });

  it("includes optional fields only when present", () => {
    const body = buildOrderBody(
      { ...values, customerEmail: " a@b.co ", notes: " hi ", couponCode: " SAVE ", marketingOptIn: true },
      cart,
      "k",
      { utmSource: "fb", utmMedium: "cpc", utmCampaign: "c", utmContent: "x" },
    );
    expect(body).toMatchObject({
      customerEmail: "a@b.co",
      notes: "hi",
      couponCode: "SAVE",
      marketingOptIn: true,
      utmSource: "fb",
      utmMedium: "cpc",
      utmCampaign: "c",
      utmContent: "x",
    });
  });

  it("does not send marketingOptIn=false (consent only when ticked)", () => {
    expect(buildOrderBody({ ...values, marketingOptIn: false }, cart, "k")).not.toHaveProperty("marketingOptIn");
  });

  it("copes with null utm and empty cart", () => {
    expect(buildOrderBody(values, cart, "k", null)).not.toHaveProperty("utmSource");
    expect(buildOrderBody(values, { items: [] } as never, "k").items).toEqual([]);
  });
});

describe("estimateTotals", () => {
  const base = {
    subtotalCents: 100_00,
    discountCents: 0,
    zoneFeeCents: 30_00,
    freeShippingThresholdCents: 500_00,
    codFeeCents: 10_00,
    paymentMethod: "COD" as const,
  };

  it("adds shipping and COD fee", () => {
    expect(estimateTotals(base)).toEqual({
      subtotal: 100_00,
      discount: 0,
      shippingFee: 30_00,
      codFee: 10_00,
      total: 140_00,
    });
  });

  it("no COD fee for online / transfer payments", () => {
    for (const paymentMethod of ["ONLINE", "INSTAPAY", "VODAFONE_CASH"] as const) {
      expect(estimateTotals({ ...base, paymentMethod }).codFee).toBe(0);
    }
  });

  it("free shipping exactly at the threshold, not one piaster below", () => {
    expect(estimateTotals({ ...base, subtotalCents: 500_00 }).shippingFee).toBe(0);
    expect(estimateTotals({ ...base, subtotalCents: 499_99 }).shippingFee).toBe(30_00);
  });

  it("checks the free-shipping threshold AFTER the discount, like the backend", () => {
    // 520 EGP basket, 50 EGP coupon -> 470 after discount: below a 500 threshold, so shipping is charged
    const t = estimateTotals({ ...base, subtotalCents: 520_00, discountCents: 50_00 });
    expect(t.shippingFee).toBe(30_00);
    expect(t.total).toBe(520_00 - 50_00 + 30_00 + 10_00);
    // exactly at the threshold after the discount -> free
    expect(estimateTotals({ ...base, subtotalCents: 550_00, discountCents: 50_00 }).shippingFee).toBe(0);
  });

  it("a null or zero threshold means free shipping is off", () => {
    expect(estimateTotals({ ...base, freeShippingThresholdCents: null, subtotalCents: 9_999_99 }).shippingFee).toBe(
      30_00,
    );
    expect(estimateTotals({ ...base, freeShippingThresholdCents: 0, subtotalCents: 9_999_99 }).shippingFee).toBe(30_00);
  });

  it("clamps the discount between 0 and the subtotal", () => {
    expect(estimateTotals({ ...base, discountCents: 999_99 }).discount).toBe(100_00);
    expect(estimateTotals({ ...base, discountCents: 999_99 }).total).toBe(30_00 + 10_00);
    expect(estimateTotals({ ...base, discountCents: -50_00 }).discount).toBe(0);
  });

  it("unknown shipping zone counts as 0 fee, never NaN", () => {
    const t = estimateTotals({ ...base, zoneFeeCents: null });
    expect(t.shippingFee).toBe(0);
    expect(Number.isNaN(t.total)).toBe(false);
  });

  it("always returns whole piasters when given whole piasters", () => {
    const t = estimateTotals({ ...base, subtotalCents: 12_345, discountCents: 1_111 });
    expect(Number.isInteger(t.total)).toBe(true);
  });
});

describe("codAvailability", () => {
  it("is hidden when disabled in settings", () => {
    expect(codAvailability({ codEnabled: false, codTotalCents: 1, codMaxAmountCents: null })).toEqual({
      visible: false,
      enabled: false,
      reason: null,
    });
  });
  it("has no limit when max is null", () => {
    expect(codAvailability({ codEnabled: true, codTotalCents: 9e9, codMaxAmountCents: null }).enabled).toBe(true);
  });
  it("allows exactly the maximum and blocks one piaster over, with a reason", () => {
    expect(codAvailability({ codEnabled: true, codTotalCents: 100, codMaxAmountCents: 100 }).enabled).toBe(true);
    const over = codAvailability({ codEnabled: true, codTotalCents: 101, codMaxAmountCents: 100 });
    expect(over).toMatchObject({ visible: true, enabled: false });
    expect(over.reason).toBeTruthy();
  });
});

describe("payment options", () => {
  it("requires both the flag and a non-blank account for transfers", () => {
    expect(paymentOptionsFrom({ instapayEnabled: true, instapayAddress: "  " }).instapay).toBe(false);
    expect(paymentOptionsFrom({ instapayEnabled: true, instapayAddress: null }).instapay).toBe(false);
    expect(paymentOptionsFrom({ instapayEnabled: false, instapayAddress: "a@instapay" }).instapay).toBe(false);
    expect(paymentOptionsFrom({ instapayEnabled: true, instapayAddress: "a@instapay" }).instapay).toBe(true);
    expect(paymentOptionsFrom({ vodafoneCashEnabled: true, vodafoneCashNumber: "010" }).vodafoneCash).toBe(true);
  });
  it("only a strict true turns card payments on", () => {
    expect(paymentOptionsFrom({}).card).toBe(false);
    expect(paymentOptionsFrom({ cardPaymentEnabled: "true" as never }).card).toBe(false);
    // The dashboard switch alone is not enough: the backend must also say card payment is available.
    expect(paymentOptionsFrom({ cardPaymentEnabled: true }).card).toBe(false);
    expect(paymentOptionsFrom({ cardPaymentEnabled: true, cardPaymentAvailable: true }).card).toBe(true);
  });
  it("default method priority: COD > InstaPay > Vodafone > card > none", () => {
    const all = { card: true, instapay: true, vodafoneCash: true };
    expect(defaultPaymentMethod(all, true)).toBe("COD");
    expect(defaultPaymentMethod({ card: true, instapay: false, vodafoneCash: false }, false)).toBe("ONLINE");
    expect(defaultPaymentMethod({ ...all, card: false }, true)).toBe("COD");
    expect(defaultPaymentMethod({ ...all, card: false }, false)).toBe("INSTAPAY");
    expect(defaultPaymentMethod({ card: false, instapay: false, vodafoneCash: true }, false)).toBe("VODAFONE_CASH");
    expect(defaultPaymentMethod({ card: false, instapay: false, vodafoneCash: false }, false)).toBeNull();
  });
  it("isTransferMethod", () => {
    expect(isTransferMethod("INSTAPAY")).toBe(true);
    expect(isTransferMethod("VODAFONE_CASH")).toBe(true);
    expect(isTransferMethod("COD")).toBe(false);
    expect(isTransferMethod(null)).toBe(false);
    expect(isTransferMethod(undefined)).toBe(false);
  });
});

describe("messages", () => {
  it("maps every order status to a label and falls back to the raw value", () => {
    for (const s of [
      "PENDING",
      "CONFIRMED",
      "PROCESSING",
      "PAID",
      "SHIPPED",
      "DELIVERED",
      "CANCELLED",
      "REFUNDED",
      "EXPIRED",
    ]) {
      expect(orderStatusLabel(s)).not.toBe(s);
    }
    expect(orderStatusLabel("MYSTERY")).toBe("MYSTERY");
    expect(orderStatusLabel(null)).toBe("");
    expect(orderStatusLabel("")).toBe("");
  });

  it("checkoutErrorMessage picks a safe message per status class", () => {
    const m429 = checkoutErrorMessage(429, "x");
    const m408 = checkoutErrorMessage(408, "x");
    const m500 = checkoutErrorMessage(500, "SQL exploded");
    expect(new Set([m429, m408, m500]).size).toBe(3);
    expect(m500).not.toContain("SQL");
    expect(checkoutErrorMessage(503, "x")).toBe(m500);
    expect(checkoutErrorMessage(401, "x")).toBe(checkoutErrorMessage(403, "y"));
    expect(checkoutErrorMessage(404, "x")).toMatch(/\S/);
    expect(checkoutErrorMessage(400, "Out of stock")).toBe("Out of stock");
    expect(checkoutErrorMessage(422, "")).toMatch(/\S/);
  });
});
