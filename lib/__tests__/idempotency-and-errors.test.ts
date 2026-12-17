// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { Cart } from "../cart";
import { IDEMPOTENCY_KEY_CONFLICT, checkoutErrorMessage, fingerprintOrder, type OrderFormValues } from "../checkout";
import { MESSAGES, currentLanguage, pickMessage } from "../messages";

const values: OrderFormValues = {
  customerName: "سارة علي",
  customerEmail: "Sara@Example.com",
  shippingAddress: "5 شارع النيل",
  shippingCity: "القاهرة",
  shippingPhone: "010 1234 5678",
  notes: "اتصلي قبل الوصول",
  couponCode: "summer20",
  paymentMethod: "COD",
  marketingOptIn: true,
};
const line = (variantId: string, quantity: number) => ({ variantId, quantity }) as Cart["items"][number];
const cart = (...items: Array<[string, number]>): Cart => ({ items: items.map(([id, q]) => line(id, q)) }) as Cart;

describe("fingerprintOrder (S5)", () => {
  const base = fingerprintOrder(values, cart(["v1", 2], ["v2", 1]));

  it("is a SHA-256 hex string and holds none of the customer's details", () => {
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    for (const detail of ["سارة", "0101234", "النيل", "Example", "summer"]) expect(base).not.toContain(detail);
  });

  it("is the same for the same order, whatever the order of lines, spaces, letter case of e-mail and coupon, or phone spacing", () => {
    expect(fingerprintOrder(values, cart(["v2", 1], ["v1", 2]))).toBe(base);
    expect(
      fingerprintOrder(
        {
          ...values,
          customerName: "  سارة علي ",
          customerEmail: " sara@example.com",
          couponCode: " SUMMER20 ",
          shippingPhone: "01012345678",
        },
        cart(["v1", 2], ["v2", 1]),
      ),
    ).toBe(base);
  });

  it.each<[string, Partial<OrderFormValues>]>([
    ["name", { customerName: "منى" }],
    ["e-mail", { customerEmail: "other@example.com" }],
    ["address", { shippingAddress: "9 شارع آخر" }],
    ["city", { shippingCity: "الجيزة" }],
    ["phone", { shippingPhone: "01099999999" }],
    ["notes", { notes: "" }],
    ["coupon", { couponCode: "" }],
    ["payment method", { paymentMethod: "INSTAPAY" }],
    ["marketing choice", { marketingOptIn: false }],
  ])("changes when the %s changes", (_name, change) => {
    expect(fingerprintOrder({ ...values, ...change }, cart(["v1", 2], ["v2", 1]))).not.toBe(base);
  });

  it("changes when the basket or a quantity changes", () => {
    expect(fingerprintOrder(values, cart(["v1", 3], ["v2", 1]))).not.toBe(base);
    expect(fingerprintOrder(values, cart(["v1", 2]))).not.toBe(base);
    expect(fingerprintOrder(values, cart(["v1", 2], ["v2", 1], ["v3", 1]))).not.toBe(base);
    expect(fingerprintOrder(values, cart(["v1", 2], ["v9", 1]))).not.toBe(base);
  });
});

describe("checkoutErrorMessage 409 (S6)", () => {
  afterEach(() => {
    document.documentElement.lang = "";
  });

  it("an idempotency conflict gets the Arabic explanation, never the server's English text", () => {
    const text = checkoutErrorMessage(
      409,
      "This idempotency key was already used for a different order",
      IDEMPOTENCY_KEY_CONFLICT,
    );
    expect(text).toBe(MESSAGES.idempotencyConflict.ar);
    expect(text).not.toMatch(/idempotency|key|already used/i);
    expect(text).toContain("تتبع الطلب");
  });

  it("the English message is used when the page language is English", () => {
    document.documentElement.lang = "en";
    expect(currentLanguage()).toBe("en");
    const text = checkoutErrorMessage(409, "x", IDEMPOTENCY_KEY_CONFLICT);
    expect(text).toBe(MESSAGES.idempotencyConflict.en);
    expect(text).toMatch(/check its status/i);
  });

  it("the page language defaults to Arabic (lang=ar, empty, or anything that is not English)", () => {
    for (const lang of ["ar", "", "fr"]) {
      document.documentElement.lang = lang;
      expect(currentLanguage()).toBe("ar");
    }
  });

  it("any other 409 is a generic, localized message too", () => {
    expect(checkoutErrorMessage(409, "Order cannot be cancelled")).toBe(MESSAGES.conflictGeneric.ar);
    expect(checkoutErrorMessage(409, "Order cannot be cancelled", "SOMETHING_ELSE")).toBe(MESSAGES.conflictGeneric.ar);
  });

  it("the other statuses keep their behaviour", () => {
    expect(checkoutErrorMessage(500, "x")).toContain("خطأ غير متوقع");
    expect(checkoutErrorMessage(429, "x")).toContain("طلبات كثيرة");
    expect(checkoutErrorMessage(400, "الكمية غير متاحة")).toBe("الكمية غير متاحة");
  });

  it("every customer message exists in both languages", () => {
    for (const [name, message] of Object.entries(MESSAGES)) {
      expect(message.ar.length, `${name} ar`).toBeGreaterThan(10);
      expect(message.en.length, `${name} en`).toBeGreaterThan(10);
      expect(pickMessage(message, "en")).toBe(message.en);
    }
  });
});
