// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CART_STORAGE_KEY, type CartItem } from "@/lib/cart";
import { CartProvider } from "@/components/cart-context";
import { CheckoutForm } from "@/components/checkout-form";
import { CheckoutSuccess, saveOrderText } from "@/components/checkout-success";
import * as api from "@/lib/api";
import { defaultPaymentMethod, paymentOptionsFrom } from "@/lib/checkout";
import { formatDecimal } from "@/components/order-view";
import type { OrderDetails, ShippingZone } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);
beforeEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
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

const renderCheckout = (
  paymentOptions: { card: boolean; instapay: boolean; vodafoneCash: boolean },
  codEnabled = true,
) => {
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [item] }));
  return render(
    <CartProvider>
      <CheckoutForm
        zones={zones}
        codEnabled={codEnabled}
        codFeeCents={0}
        codMaxAmountCents={null}
        freeShippingThresholdCents={null}
        minimumOrderAmountCents={0}
        paymentOptions={paymentOptions}
      />
    </CartProvider>,
  );
};

describe("payment options from the store settings", () => {
  it("needs both the switch and the number/address", () => {
    expect(paymentOptionsFrom({ instapayEnabled: true, instapayAddress: "" })).toEqual({
      card: false,
      instapay: false,
      vodafoneCash: false,
    });
    expect(
      paymentOptionsFrom({
        cardPaymentEnabled: true,
        cardPaymentAvailable: true,
        instapayEnabled: true,
        instapayAddress: "rive@instapay",
        vodafoneCashEnabled: true,
        vodafoneCashNumber: "01012345678",
      }),
    ).toEqual({ card: true, instapay: true, vodafoneCash: true });
    // The transfers do not depend on card availability.
    expect(
      paymentOptionsFrom({
        cardPaymentEnabled: true,
        cardPaymentAvailable: false,
        instapayEnabled: true,
        instapayAddress: "rive@instapay",
        vodafoneCashEnabled: true,
        vodafoneCashNumber: "01012345678",
      }),
    ).toEqual({ card: false, instapay: true, vodafoneCash: true });
  });

  it("pre-selects cash on delivery, then the transfers, then card", () => {
    expect(defaultPaymentMethod({ card: true, instapay: true, vodafoneCash: true }, true)).toBe("COD");
    expect(defaultPaymentMethod({ card: true, instapay: true, vodafoneCash: true }, false)).toBe("INSTAPAY");
    expect(defaultPaymentMethod({ card: true, instapay: false, vodafoneCash: false }, false)).toBe("ONLINE");
    expect(defaultPaymentMethod({ card: false, instapay: true, vodafoneCash: true }, true)).toBe("COD");
    expect(defaultPaymentMethod({ card: false, instapay: true, vodafoneCash: true }, false)).toBe("INSTAPAY");
    expect(defaultPaymentMethod({ card: false, instapay: false, vodafoneCash: true }, false)).toBe("VODAFONE_CASH");
    expect(defaultPaymentMethod({ card: false, instapay: false, vodafoneCash: false }, false)).toBeNull();
  });
});

describe("checkout payment buttons", () => {
  it("hides card payment while it is off and shows InstaPay and Vodafone Cash", async () => {
    renderCheckout({ card: false, instapay: true, vodafoneCash: true });
    expect(await screen.findByText("إنستا باي")).toBeTruthy();
    expect(screen.getByText("فودافون كاش")).toBeTruthy();
    expect(screen.queryByText(/الدفع بالبطاقة/)).toBeNull();
  });

  it("shows a clear message when no payment method is on", async () => {
    renderCheckout({ card: false, instapay: false, vodafoneCash: false }, false);
    expect(await screen.findByText(/مفيش طريقة دفع متاحة/)).toBeTruthy();
  });
});

describe("after ordering by transfer", () => {
  const order = (over: Partial<OrderDetails> = {}): OrderDetails => ({
    id: "ord_1",
    orderNumber: "RIV-77",
    status: "PENDING",
    paymentStatus: "PENDING",
    paymentMethod: "VODAFONE_CASH",
    subtotal: "300.00",
    discount: "0.00",
    shippingFee: "50.00",
    codFee: "0.00",
    totalAmount: "350.00",
    reservationExpiresAt: new Date(Date.now() + 23 * 3600_000).toISOString(),
    items: [],
    ...over,
  });

  it("shows the amount, the wallet number and the upload button", async () => {
    vi.spyOn(api, "getOrder").mockResolvedValue(order());
    render(<CheckoutSuccess orderNumber="RIV-77" whatsappNumber={null} vodafoneCashNumber="01098765432" />);
    expect(await screen.findByText("01098765432")).toBeTruthy();
    expect(document.body.textContent).toContain(formatDecimal("350.00"));
    expect(screen.getByText("ارفعي صورة التحويل")).toBeTruthy();
    expect(screen.getByText(/فاضل خطوة الدفع/)).toBeTruthy();
  });

  it("uploads the screenshot (the gateway adds the order's access token; none is passed here) and then says it is under review", async () => {
    const getOrder = vi
      .spyOn(api, "getOrder")
      .mockResolvedValueOnce(order())
      .mockResolvedValue(order({ paymentProofUrl: "https://res.cloudinary.com/x/p.jpg" }));
    const upload = vi
      .spyOn(api, "uploadPaymentProof")
      .mockResolvedValue({ paymentProofUrl: "https://res.cloudinary.com/x/p.jpg", paymentProofAt: "now" });

    // jsdom has no real object URLs (and Vitest cannot read a jsdom Blob's bytes with jsdom >= 31.3): the preview URL is faked here
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview");
    render(<CheckoutSuccess orderNumber="RIV-77" whatsappNumber={null} vodafoneCashNumber="01098765432" />);
    const input = (await screen.findByLabelText("صورة التحويل")) as HTMLInputElement;
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "shot.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [png] } });

    await waitFor(() => expect(upload).toHaveBeenCalled());
    expect(upload.mock.calls[0][0]).toBe("RIV-77");
    expect(upload.mock.calls[0]).toHaveLength(3); // (orderNumber, file, fileName): no token argument exists (F-06)
    expect(await screen.findByText("وصلتنا صورة التحويل 🤍")).toBeTruthy();
    expect(getOrder).toHaveBeenCalledTimes(2);
  });

  it("explains a cancelled transfer order instead of asking for money", async () => {
    vi.spyOn(api, "getOrder").mockResolvedValue(order({ status: "EXPIRED" }));
    render(<CheckoutSuccess orderNumber="RIV-77" whatsappNumber={null} vodafoneCashNumber="01098765432" />);
    expect(await screen.findByText("الطلب ده اتلغى")).toBeTruthy();
    expect(screen.queryByText("ارفعي صورة التحويل")).toBeNull();
  });
});

describe("saving the order number", () => {
  it("offers to keep the order number and tracking link in WhatsApp", async () => {
    vi.spyOn(api, "getOrder").mockResolvedValue({
      id: "ord_1",
      orderNumber: "RIV-77",
      status: "CONFIRMED",
      paymentStatus: "PENDING",
      paymentMethod: "COD",
      subtotal: "300.00",
      discount: "0.00",
      shippingFee: "50.00",
      codFee: "0.00",
      totalAmount: "350.00",
      items: [],
    } as OrderDetails);
    render(<CheckoutSuccess orderNumber="RIV-77" whatsappNumber={null} />);
    const link = (await screen.findByText("احفظي رقم الطلب على واتساب")).closest("a")!;
    const text = decodeURIComponent(link.getAttribute("href")!.split("text=")[1]);
    expect(text).toContain("RIV-77");
    expect(text).toContain("/orders/RIV-77");
    expect(saveOrderText("RIV-1", "https://riveeg.com")).toContain("https://riveeg.com/orders/RIV-1");
  });
});
