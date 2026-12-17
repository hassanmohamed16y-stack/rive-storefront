// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CART_STORAGE_KEY, type CartItem } from "@/lib/cart";
import { CartProvider } from "@/components/cart-context";
import { CheckoutForm } from "@/components/checkout-form";
import * as api from "@/lib/api";
import { IDEMPOTENCY_KEY_CONFLICT } from "@/lib/checkout";
import { MESSAGES } from "@/lib/messages";
import * as secureId from "@/lib/secure-id";
import { IDEMPOTENCY_STORAGE_KEY } from "@/lib/orders-storage";
import type { CreatedOrder, ShippingZone } from "@/lib/types";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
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

function setup(card = false) {
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [item] }));
  const utils = render(
    <CartProvider>
      <CheckoutForm
        zones={zones}
        codEnabled
        codFeeCents={1000}
        codMaxAmountCents={null}
        freeShippingThresholdCents={null}
        minimumOrderAmountCents={0}
        paymentOptions={{ card, instapay: false, vodafoneCash: false }}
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
  return { ...utils, type, submit, fillValid };
}

const order = (over: Partial<CreatedOrder> = {}) =>
  ({ id: "o1", orderNumber: "RV-1001", hasGuestAccess: true, paymentMethod: "COD", ...over }) as CreatedOrder;
const keyOf = (create: { mock: { calls: unknown[][] } }, call: number) =>
  (create.mock.calls[call][0] as { idempotencyKey: string }).idempotencyKey;

describe("checkout idempotency key lifecycle (S5)", () => {
  it("a network failure then a retry of the SAME order sends the same key (no duplicate order)", async () => {
    const create = vi
      .spyOn(api, "createOrder")
      .mockRejectedValueOnce(new TypeError("network down"))
      .mockResolvedValueOnce(order());
    const { submit, fillValid } = setup();
    fillValid();
    submit();
    await screen.findByText(/تعذر الاتصال بالخادم/);
    submit();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(keyOf(create, 1)).toBe(keyOf(create, 0));
  });

  it("changing the order between attempts (a detail, here the notes) sends a NEW key", async () => {
    const create = vi
      .spyOn(api, "createOrder")
      .mockRejectedValueOnce(new TypeError("network down"))
      .mockResolvedValueOnce(order());
    const { submit, fillValid, type } = setup();
    fillValid();
    submit();
    await screen.findByText(/تعذر الاتصال بالخادم/);
    type("notes", "اتصلي قبل الوصول");
    submit();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(keyOf(create, 1)).not.toBe(keyOf(create, 0));
  });

  it("changing the basket between attempts sends a NEW key", async () => {
    const create = vi
      .spyOn(api, "createOrder")
      .mockRejectedValueOnce(new TypeError("network down"))
      .mockResolvedValueOnce(order());
    const { submit, fillValid } = setup();
    fillValid();
    submit();
    await screen.findByText(/تعذر الاتصال بالخادم/);
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [{ ...item, quantity: 3 }] }));
    window.dispatchEvent(new StorageEvent("storage", { key: CART_STORAGE_KEY }));
    // the cart store re-reads on the next render of the form
    await waitFor(() => expect(screen.getAllByText(/3/).length).toBeGreaterThan(0));
    submit();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(keyOf(create, 1)).not.toBe(keyOf(create, 0));
  });

  it("a confirmed order retires the key", async () => {
    vi.spyOn(api, "createOrder").mockResolvedValue(order());
    const { submit, fillValid } = setup();
    fillValid();
    submit();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/checkout/success?orderNumber=RV-1001"));
    expect(window.sessionStorage.getItem(IDEMPOTENCY_STORAGE_KEY)).toBeNull();
  });

  it("the stored key record holds a hash, never the customer's details", async () => {
    vi.spyOn(api, "createOrder").mockRejectedValue(new TypeError("down"));
    const { submit, fillValid } = setup();
    fillValid();
    submit();
    await screen.findByText(/تعذر الاتصال بالخادم/);
    const raw = window.sessionStorage.getItem(IDEMPOTENCY_STORAGE_KEY) ?? "";
    expect(JSON.parse(raw).fingerprint).toMatch(/^[0-9a-f]{64}$/);
    for (const detail of ["سارة", "01012345678", "النيل"]) expect(raw).not.toContain(detail);
  });
});

describe("HTTP 409 (S6)", () => {
  it("an idempotency conflict is explained in Arabic, the server's English text is not shown, and nothing is retried or re-keyed", async () => {
    const create = vi
      .spyOn(api, "createOrder")
      .mockRejectedValue(
        new api.ApiError(409, "This idempotency key was already used for a different order", IDEMPOTENCY_KEY_CONFLICT),
      );
    const { submit, fillValid } = setup();
    fillValid();
    submit();
    expect(await screen.findByText(MESSAGES.idempotencyConflict.ar)).toBeTruthy();
    expect(screen.queryByText(/idempotency/i)).toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
    const keyAtConflict = window.sessionStorage.getItem(IDEMPOTENCY_STORAGE_KEY);
    // the customer submitting again is a deliberate action and does not silently create another key
    submit();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(window.sessionStorage.getItem(IDEMPOTENCY_STORAGE_KEY)).toBe(keyAtConflict);
    expect(keyOf(create, 1)).toBe(keyOf(create, 0));
    expect(push).not.toHaveBeenCalled();
  });
});

describe("no secure random source (S9)", () => {
  it("the order is NOT sent, a localized message is shown, and the form is usable again", async () => {
    const create = vi.spyOn(api, "createOrder").mockResolvedValue(order());
    const { submit, fillValid } = setup();
    fillValid();
    // (The random source itself is tested in lib/__tests__/secure-id.test.ts; stubbing the global crypto here
    // would also break unrelated page code such as the analytics event ids.)
    const source = vi.spyOn(secureId, "generateSecureUuid").mockImplementation(() => {
      throw new secureId.SecureRandomUnavailableError();
    });
    submit();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(MESSAGES.secureIdUnavailable.ar);
    expect(create).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    source.mockRestore();
    submit();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  });
});

describe("untrusted payment address (S7)", () => {
  it("a card order whose payment address is refused is not navigated; the customer goes to the order page to retry", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    vi.spyOn(api, "createOrder").mockResolvedValue(order({ paymentMethod: "ONLINE" }));
    vi.spyOn(api, "createCheckoutSession").mockRejectedValue(new api.ApiError(502, "x", api.PAYMENT_REDIRECT_REJECTED));
    const { submit, fillValid, container } = setup(true);
    fillValid();
    const card = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.includes("بطاقة"));
    if (card) fireEvent.click(card);
    submit();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/orders/RV-1001?payment=failed"));
    expect(assign).not.toHaveBeenCalled();
  });
});
