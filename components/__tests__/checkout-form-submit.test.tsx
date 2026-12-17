// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CART_STORAGE_KEY, type CartItem } from "@/lib/cart";
import { CartProvider } from "@/components/cart-context";
import { CheckoutForm } from "@/components/checkout-form";
import * as api from "@/lib/api";
import type { CreatedOrder, ShippingZone } from "@/lib/types";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(cleanup);
beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
  push.mockReset();
});

const item: CartItem = {
  variantId: "v1",
  productId: "p1",
  slug: "robe",
  name: "روب",
  imageUrl: "https://res.cloudinary.com/demo/image/upload/robe.jpg",
  size: "M",
  colorHex: "#7F3B3B",
  unitPriceCents: 30000,
  quantity: 2,
  maxStock: 5,
};
const zones: ShippingZone[] = [{ id: "z1", cityLabel: "القاهرة", price: "50.00", estimatedDays: 2 }];

type Opts = { card?: boolean; cod?: boolean; codMax?: number | null; minimum?: number };
function setup(opts: Opts = {}) {
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [item] }));
  const utils = render(
    <CartProvider>
      <CheckoutForm
        zones={zones}
        codEnabled={opts.cod ?? true}
        codFeeCents={1000}
        codMaxAmountCents={opts.codMax ?? null}
        freeShippingThresholdCents={null}
        minimumOrderAmountCents={opts.minimum ?? 0}
        paymentOptions={{ card: opts.card ?? false, instapay: false, vodafoneCash: false }}
      />
    </CartProvider>,
  );
  const field = (id: string) => utils.container.querySelector<HTMLInputElement>(`#${id}`)!;
  const type = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
  const submit = () => fireEvent.submit(utils.container.querySelector("form")!);
  const fillValid = () => {
    type("customerName", "سارة علي");
    type("shippingPhone", "01012345678");
    type("shippingAddress", "5 شارع النيل");
    type("shippingCity", "القاهرة");
  };
  return { ...utils, field, type, submit, fillValid };
}

const order = (over: Partial<CreatedOrder> = {}) =>
  ({ id: "o1", orderNumber: "RV-1001", hasGuestAccess: true, paymentMethod: "COD", ...over }) as CreatedOrder;

describe("CheckoutForm validation", () => {
  it("shows every field error and does not call the API for an empty form", async () => {
    const create = vi.spyOn(api, "createOrder");
    const { submit } = setup();
    await screen.findByText("سلتك فارغة").catch(() => undefined);
    submit();
    expect(await screen.findByText("الاسم يجب أن يكون بين 2 و120 حرفًا")).toBeTruthy();
    expect(screen.getByText("من فضلك أدخلي رقم موبايل مصري صحيح")).toBeTruthy();
    expect(screen.getByText("العنوان مطلوب")).toBeTruthy();
    // also the select placeholder, so the text appears at least twice
    expect(screen.getAllByText("اختاري المدينة").length).toBeGreaterThanOrEqual(2);
    expect(create).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("rejects a bad phone and a bad optional e-mail, but allows an empty e-mail", async () => {
    const create = vi.spyOn(api, "createOrder").mockResolvedValue(order());
    const { submit, fillValid, type } = setup();
    fillValid();
    type("shippingPhone", "0123");
    type("customerEmail", "not-an-email");
    submit();
    expect(await screen.findByText("من فضلك أدخلي رقم موبايل مصري صحيح")).toBeTruthy();
    expect(screen.getByText("من فضلك أدخلي بريدًا إلكترونيًا صحيحًا")).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
    type("shippingPhone", "01012345678");
    type("customerEmail", "");
    submit();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  });

  it("rejects notes over the limit", async () => {
    const create = vi.spyOn(api, "createOrder");
    const { submit, fillValid, type } = setup();
    fillValid();
    type("notes", "x".repeat(501));
    submit();
    expect(await screen.findByText(/الملاحظات يجب ألا تتجاوز 500/)).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });
});

describe("CheckoutForm submit", () => {
  it("sends the exact body (no prices), saves the order, clears the cart and goes to the success page", async () => {
    // A random id is hex: one that happens to contain "fee" must not look like a price field (it failed CI once).
    vi.spyOn(crypto, "randomUUID").mockReturnValue("8325b373-156d-4bea-b511-f2c2feecae47");
    const create = vi.spyOn(api, "createOrder").mockResolvedValue(order());
    const { submit, fillValid, type } = setup();
    fillValid();
    type("notes", "  اتصلي قبل الوصول ");
    submit();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/checkout/success?orderNumber=RV-1001"));
    const body = create.mock.calls[0][0] as unknown as Record<string, unknown>;
    expect(body).toMatchObject({
      customerName: "سارة علي",
      shippingPhone: "01012345678",
      shippingAddress: "5 شارع النيل",
      shippingCity: "القاهرة",
      paymentMethod: "COD",
      notes: "اتصلي قبل الوصول",
      items: [{ productVariantId: "v1", quantity: 2 }],
    });
    expect(typeof body.idempotencyKey).toBe("string");
    // the random idempotency key is not part of what is checked for price fields
    const { idempotencyKey: _key, ...withoutKey } = body;
    void _key;
    expect(JSON.stringify(withoutKey)).not.toMatch(/price|total|fee/i);
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY) ?? '{"items":[]}').items).toHaveLength(0);
    // F-06: nothing about the order access is kept in browser storage (the token is an HttpOnly cookie set by the gateway)
    expect(window.localStorage.getItem("rive-orders-v1")).toBeNull();
    expect(JSON.stringify({ ...window.localStorage })).not.toMatch(/guestAccessToken|tok/);
  });

  it("ignores a second submit while the first is in flight (no duplicate orders)", async () => {
    let resolve!: (o: CreatedOrder) => void;
    const create = vi.spyOn(api, "createOrder").mockImplementation(() => new Promise((r) => (resolve = r)));
    const { submit, fillValid } = setup();
    fillValid();
    submit();
    submit();
    submit();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    resolve(order());
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
  });

  it("shows the server's message for a 400 and lets the customer retry", async () => {
    const create = vi
      .spyOn(api, "createOrder")
      .mockRejectedValueOnce(new api.ApiError(400, "الكمية غير متاحة"))
      .mockResolvedValueOnce(order());
    const { submit, fillValid } = setup();
    fillValid();
    submit();
    expect(await screen.findByText("الكمية غير متاحة")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY)!).items).toHaveLength(1);
    submit();
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(create).toHaveBeenCalledTimes(2);
    // the same idempotency key is reused on retry, so a double charge is impossible
    expect((create.mock.calls[0][0] as { idempotencyKey: string }).idempotencyKey).toBe(
      (create.mock.calls[1][0] as { idempotencyKey: string }).idempotencyKey,
    );
  });

  it("hides internals of a 500 behind a friendly message", async () => {
    vi.spyOn(api, "createOrder").mockRejectedValue(new api.ApiError(500, "SQL exploded at line 9"));
    const { submit, fillValid } = setup();
    fillValid();
    submit();
    expect(await screen.findByText(/حدث خطأ غير متوقع في الخادم/)).toBeTruthy();
    expect(screen.queryByText(/SQL/)).toBeNull();
  });

  it("shows a connection message when the request itself fails", async () => {
    vi.spyOn(api, "createOrder").mockRejectedValue(new TypeError("Failed to fetch"));
    const { submit, fillValid } = setup();
    fillValid();
    submit();
    expect(await screen.findByText(/تعذر الاتصال بالخادم/)).toBeTruthy();
  });

  it("does not clear the cart or navigate if this browser did not get access to the order", async () => {
    vi.spyOn(api, "createOrder").mockResolvedValue(order({ hasGuestAccess: false } as never));
    const { submit, fillValid } = setup();
    fillValid();
    submit();
    expect(await screen.findByText("لم يتم استلام رمز الوصول للطلب من الخادم.")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY)!).items).toHaveLength(1);
  });
});

describe("CheckoutForm online payment", () => {
  it("sends the customer to the order page with payment=failed when the payment session can't be created", async () => {
    vi.spyOn(api, "createOrder").mockResolvedValue(order({ paymentMethod: "ONLINE" }));
    vi.spyOn(api, "createCheckoutSession").mockRejectedValue(new Error("paymob down"));
    const { submit, fillValid } = setup({ card: true });
    fillValid();
    submit();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/orders/RV-1001?payment=failed"));
  });

  it("creates the payment session with the order id only (no token is handled by the page)", async () => {
    vi.spyOn(api, "createOrder").mockResolvedValue(order({ paymentMethod: "ONLINE" }));
    const session = vi.spyOn(api, "createCheckoutSession").mockRejectedValue(new Error("stop before redirect"));
    const { submit, fillValid } = setup({ card: true });
    fillValid();
    submit();
    await waitFor(() => expect(session).toHaveBeenCalledWith("o1"));
  });
});

describe("CheckoutForm coupons", () => {
  const apply = async (setupResult: ReturnType<typeof setup>) => {
    fireEvent.change(setupResult.field("couponCode"), { target: { value: " SAVE10 " } });
    fireEvent.click(screen.getByRole("button", { name: /تطبيق/ }));
  };

  it("applies a valid coupon and shows the discount", async () => {
    const v = vi.spyOn(api, "validateCoupon").mockResolvedValue({ valid: true, discountAmount: 60 } as never);
    const s = setup();
    await apply(s);
    await waitFor(() => expect(v).toHaveBeenCalledWith("SAVE10", 600));
    expect((await screen.findAllByTestId("summary-discount")).length).toBeGreaterThan(0);
  });

  it("shows an error and no discount for an invalid coupon", async () => {
    vi.spyOn(api, "validateCoupon").mockResolvedValue({ valid: false, discountAmount: 0 } as never);
    const s = setup();
    await apply(s);
    expect(await screen.findByText("الكوبون غير صالح")).toBeTruthy();
    expect(screen.queryAllByTestId("summary-discount")).toHaveLength(0);
  });

  it("falls back to a generic message when the coupon check itself fails", async () => {
    vi.spyOn(api, "validateCoupon").mockRejectedValue(new Error("offline"));
    const s = setup();
    await apply(s);
    expect(await screen.findByText("تعذر التحقق من الكوبون. حاولي مرة أخرى.")).toBeTruthy();
  });

  it("sends the applied coupon code with the order", async () => {
    vi.spyOn(api, "validateCoupon").mockResolvedValue({ valid: true, discountAmount: 10 } as never);
    const create = vi.spyOn(api, "createOrder").mockResolvedValue(order());
    const s = setup();
    s.fillValid();
    await apply(s);
    await screen.findAllByTestId("summary-discount");
    s.submit();
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toMatchObject({ couponCode: "SAVE10" });
  });
});

describe("CheckoutForm cash on delivery limits", () => {
  it("compares the limit to the total WITHOUT the COD fee, like the backend", async () => {
    // cart 600 + shipping 50 = 650; COD fee 10. With a 650 limit the backend accepts COD.
    const create = vi.spyOn(api, "createOrder").mockResolvedValue(order());
    const { submit, fillValid } = setup({ codMax: 65000 });
    fillValid();
    submit();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0]).toMatchObject({ paymentMethod: "COD" });
  });

  it("blocks COD above the maximum and never calls the API", async () => {
    const create = vi.spyOn(api, "createOrder");
    const { submit, fillValid } = setup({ codMax: 1000 });
    fillValid();
    submit();
    await waitFor(() => expect(screen.getAllByText(/غير متاح/).length).toBeGreaterThan(0));
    expect(create).not.toHaveBeenCalled();
  });
});

describe("CheckoutForm mobile submit bar", () => {
  it("sits above the site's bottom navigation, so the button is not covered on phones", async () => {
    setup();
    const bar = await screen.findByTestId("checkout-mobile-bar");
    // The bottom navigation is fixed at bottom-0 with a higher z-index and is 4rem high; at bottom-0
    // this bar was hidden behind it (verified in a real mobile browser). It must start above it.
    expect(bar.className).toContain("bottom-[calc(4rem+env(safe-area-inset-bottom))]");
    expect(bar.className).not.toMatch(/(^|\s)bottom-0(\s|$)/);
    expect(bar.className).toContain("md:hidden");
    expect(bar.querySelector('button[type="submit"]')).toBeTruthy();
  });
});
