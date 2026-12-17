// @vitest-environment jsdom
/**
 * Card payment is offered only when the dashboard switch is on AND the backend says card payment
 * is available (cardPaymentAvailable). Anything else (gate off, switch off, settings not loaded,
 * an older backend without the field) hides it, and a card order is never sent from the form.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CART_STORAGE_KEY, type CartItem } from "@/lib/cart";
import { CartProvider } from "@/components/cart-context";
import { CheckoutForm } from "@/components/checkout-form";
import CheckoutPage from "@/app/checkout/page";
import * as api from "@/lib/api";
import { ApiError } from "@/lib/api";
import { CARD_PAYMENT_UNAVAILABLE, paymentOptionsFrom } from "@/lib/checkout";
import { COPY } from "@/lib/copy";
import type { CreatedOrder, PublicSiteSettings, ShippingZone } from "@/lib/types";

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
  quantity: 1,
  maxStock: 5,
};
const zones: ShippingZone[] = [{ id: "z1", cityLabel: "القاهرة", price: "50.00", estimatedDays: 2 }];

const settings = (over: Partial<PublicSiteSettings> = {}) =>
  ({
    storeName: "RIVÉ",
    isMaintenanceMode: false,
    minimumOrderAmount: "0.00",
    freeShippingThreshold: null,
    codEnabled: true,
    codFee: "10.00",
    codMaxAmount: null,
    cardPaymentEnabled: true,
    cardPaymentAvailable: true,
    instapayEnabled: true,
    instapayAddress: "rive@instapay",
    vodafoneCashEnabled: true,
    vodafoneCashNumber: "01012345678",
    ...over,
  }) as PublicSiteSettings;

const cardLabel = COPY.checkoutPage.onlineLabel;
const cardRadio = (c: HTMLElement) => c.querySelector<HTMLInputElement>('input[name="paymentMethod"][value="ONLINE"]');
const radio = (c: HTMLElement, value: string) =>
  c.querySelector<HTMLInputElement>(`input[name="paymentMethod"][value="${value}"]`);

function renderForm(s: PublicSiteSettings | "no-options") {
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [item] }));
  const utils = render(
    <CartProvider>
      <CheckoutForm
        zones={zones}
        codEnabled={s === "no-options" ? true : s.codEnabled}
        codFeeCents={1000}
        codMaxAmountCents={null}
        freeShippingThresholdCents={null}
        minimumOrderAmountCents={0}
        {...(s === "no-options" ? {} : { paymentOptions: paymentOptionsFrom(s) })}
      />
    </CartProvider>,
  );
  const type = (id: string, value: string) =>
    fireEvent.change(utils.container.querySelector<HTMLInputElement>(`#${id}`)!, { target: { value } });
  const fillValid = () => {
    type("customerName", "سارة علي");
    type("shippingPhone", "01012345678");
    type("shippingAddress", "5 شارع النيل");
    type("shippingCity", "القاهرة");
  };
  const submit = () => fireEvent.submit(utils.container.querySelector("form")!);
  return { ...utils, fillValid, submit };
}

describe("which payment options the settings give", () => {
  it.each([
    ["switch on + backend available", { cardPaymentEnabled: true, cardPaymentAvailable: true }, true],
    ["backend gate off", { cardPaymentEnabled: true, cardPaymentAvailable: false }, false],
    ["dashboard switch off", { cardPaymentEnabled: false, cardPaymentAvailable: true }, false],
    ["both off", { cardPaymentEnabled: false, cardPaymentAvailable: false }, false],
    ["an older backend without the field", { cardPaymentEnabled: true, cardPaymentAvailable: undefined }, false],
    ["a non-boolean value", { cardPaymentEnabled: true, cardPaymentAvailable: "true" as never }, false],
    ["null", { cardPaymentEnabled: true, cardPaymentAvailable: null as never }, false],
  ])("%s -> card %s", (_label, over, expected) => {
    expect(paymentOptionsFrom(settings(over)).card).toBe(expected);
  });

  it("the other methods follow only their own settings, whatever the card state is", () => {
    for (const cardPaymentAvailable of [true, false, undefined]) {
      const o = paymentOptionsFrom(settings({ cardPaymentAvailable }));
      expect(o.instapay).toBe(true);
      expect(o.vodafoneCash).toBe(true);
    }
    expect(paymentOptionsFrom(settings({ instapayEnabled: false })).instapay).toBe(false);
    expect(paymentOptionsFrom(settings({ vodafoneCashNumber: "" })).vodafoneCash).toBe(false);
  });
});

describe("CheckoutForm: the card option", () => {
  it("1. is shown when card payment is available, but cash on delivery stays first and pre-selected", async () => {
    const { container } = renderForm(settings());
    expect(await screen.findByText(cardLabel)).toBeTruthy();
    expect(cardRadio(container)?.checked).toBe(false);
    expect(radio(container, "COD")?.checked).toBe(true);
    // cash on delivery is listed before the card option
    const order = Array.from(container.querySelectorAll<HTMLInputElement>('input[name="paymentMethod"]')).map(
      (i) => i.value,
    );
    expect(order.indexOf("COD")).toBeLessThan(order.indexOf("ONLINE"));
  });

  it("2. is not shown when the backend gate is off; the other methods stay", async () => {
    const { container } = renderForm(settings({ cardPaymentAvailable: false }));
    await waitFor(() => expect(radio(container, "COD")).toBeTruthy());
    expect(screen.queryByText(cardLabel)).toBeNull();
    expect(cardRadio(container)).toBeNull();
    expect(radio(container, "COD")?.checked).toBe(true); // next available method is pre-selected
    expect(radio(container, "INSTAPAY")).toBeTruthy();
    expect(radio(container, "VODAFONE_CASH")).toBeTruthy();
  });

  it("3. is not shown when the dashboard switch is off", async () => {
    const { container } = renderForm(settings({ cardPaymentEnabled: false }));
    await waitFor(() => expect(radio(container, "COD")).toBeTruthy());
    expect(cardRadio(container)).toBeNull();
  });

  it("is not shown when the form gets no payment options at all (fail closed default)", async () => {
    const { container } = renderForm("no-options");
    await waitFor(() => expect(radio(container, "COD")).toBeTruthy());
    expect(cardRadio(container)).toBeNull();
  });

  it("5. each alternative follows its own setting while card is unavailable", async () => {
    const { container } = renderForm(
      settings({ cardPaymentAvailable: false, instapayEnabled: false, codEnabled: false }),
    );
    await waitFor(() => expect(radio(container, "VODAFONE_CASH")).toBeTruthy());
    expect(cardRadio(container)).toBeNull();
    expect(radio(container, "INSTAPAY")).toBeNull();
    expect(radio(container, "VODAFONE_CASH")?.checked).toBe(true);
  });

  it("6. with card unavailable, the order that is sent is never a card order", async () => {
    const create = vi
      .spyOn(api, "createOrder")
      .mockResolvedValue({ id: "o1", orderNumber: "RV-1", hasGuestAccess: true, paymentMethod: "COD" } as CreatedOrder);
    const session = vi.spyOn(api, "createCheckoutSession");
    const { container, fillValid, submit } = renderForm(settings({ cardPaymentAvailable: false }));
    await waitFor(() => expect(radio(container, "COD")).toBeTruthy());
    fillValid();
    submit();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0].paymentMethod).toBe("COD");
    expect(session).not.toHaveBeenCalled();
  });

  it("6b. with no method available at all, nothing is sent", async () => {
    const create = vi.spyOn(api, "createOrder");
    const { fillValid, submit } = renderForm(
      settings({ cardPaymentAvailable: false, codEnabled: false, instapayEnabled: false, vodafoneCashEnabled: false }),
    );
    expect((await screen.findAllByText(COPY.checkoutPage.noPaymentMethod)).length).toBeGreaterThan(0);
    fillValid();
    submit();
    await new Promise((r) => setTimeout(r, 20));
    expect(create).not.toHaveBeenCalled();
  });

  it("an open checkout whose card payment was switched off: clear message, card hidden, no payment session, retry with another method works", async () => {
    const create = vi
      .spyOn(api, "createOrder")
      .mockRejectedValueOnce(new ApiError(400, "Card payment is not available right now", CARD_PAYMENT_UNAVAILABLE))
      .mockResolvedValueOnce({
        id: "o2",
        orderNumber: "RV-2",
        hasGuestAccess: true,
        paymentMethod: "COD",
      } as CreatedOrder);
    const session = vi.spyOn(api, "createCheckoutSession");
    const { container, fillValid, submit } = renderForm(settings());
    await waitFor(() => expect(cardRadio(container)).toBeTruthy());
    fireEvent.click(cardRadio(container)!); // the customer chooses the card (cash on delivery is the default)
    await waitFor(() => expect(cardRadio(container)?.checked).toBe(true));
    fillValid();
    submit();

    expect(await screen.findByText(COPY.checkoutPage.cardUnavailable)).toBeTruthy();
    expect(create.mock.calls[0][0].paymentMethod).toBe("ONLINE");
    expect(session).not.toHaveBeenCalled(); // no order was created, so no payment session
    expect(push).not.toHaveBeenCalled();
    await waitFor(() => expect(cardRadio(container)).toBeNull()); // the option is gone
    expect(screen.queryByText("Card payment is not available right now")).toBeNull(); // not the raw backend text

    // The next method is pre-selected; submitting again sends that method, not the card.
    await waitFor(() => expect(radio(container, "COD")?.checked).toBe(true));
    submit();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(create.mock.calls[1][0].paymentMethod).toBe("COD");
    expect(session).not.toHaveBeenCalled();
  });
});

describe("checkout page: settings from the backend", () => {
  const renderPage = async () => {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [item] }));
    return render(<CartProvider>{await CheckoutPage()}</CartProvider>);
  };

  it("4. a failed settings request shows the error screen: no payment option, no card", async () => {
    vi.spyOn(api, "getPublicSiteSettings").mockRejectedValue(new ApiError(503, "down"));
    vi.spyOn(api, "getShippingZones").mockResolvedValue(zones);
    const { container } = await renderPage();
    expect(screen.getByText("تعذر تحميل بيانات الشحن وإعدادات المتجر")).toBeTruthy();
    expect(container.querySelector('input[name="paymentMethod"]')).toBeNull();
    expect(screen.queryByText(cardLabel)).toBeNull();
  });

  it("the page offers card only when the backend reports it available", async () => {
    vi.spyOn(api, "getShippingZones").mockResolvedValue(zones);
    vi.spyOn(api, "getPublicSiteSettings").mockResolvedValue(settings({ cardPaymentAvailable: false }));
    const off = await renderPage();
    await waitFor(() => expect(radio(off.container, "COD")).toBeTruthy());
    expect(cardRadio(off.container)).toBeNull();
    cleanup();

    vi.spyOn(api, "getPublicSiteSettings").mockResolvedValue(settings());
    const on = await renderPage();
    await waitFor(() => expect(cardRadio(on.container)).toBeTruthy());
  });
});

describe("the backend's error code reaches the form", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("createOrder throws an ApiError carrying the code and status of the refusal", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            statusCode: 400,
            message: "Card payment is not available right now",
            code: CARD_PAYMENT_UNAVAILABLE,
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const error = await api.createOrder({ paymentMethod: "ONLINE" } as never).then(
      () => null,
      (e) => e,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(400);
    expect(error.code).toBe(CARD_PAYMENT_UNAVAILABLE);
    // RIV-REV-090: the guest session is ensured first (cookie only), then the order itself is sent - exactly these two calls
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual(["/api/guest/session/ensure", "/api/guest/orders"]);
  });

  it("an error without a code keeps code undefined", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "bad", code: 42 }), { status: 400 })),
    );
    const error = await api.createOrder({} as never).then(
      () => null,
      (e) => e,
    );
    expect(error.code).toBeUndefined();
  });
});
