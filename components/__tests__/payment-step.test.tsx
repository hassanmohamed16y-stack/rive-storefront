// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CART_STORAGE_KEY, type CartItem } from "@/lib/cart";
import { CartProvider } from "@/components/cart-context";
import { CheckoutForm } from "@/components/checkout-form";
import { formatEGP } from "@/lib/money";
import * as api from "@/lib/api";
import type { CreatedOrder } from "@/lib/types";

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
  unitPriceCents: 130000,
  quantity: 1,
  maxStock: 5,
};
const zones = [{ id: "z1", cityLabel: "القاهرة", price: "60.00", estimatedDays: 2 }];

function setup(options: { card?: boolean; codFeeCents?: number; instapay?: boolean } = {}) {
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [item] }));
  const utils = render(
    <CartProvider>
      <CheckoutForm
        zones={zones}
        codEnabled
        codFeeCents={options.codFeeCents ?? 0}
        codMaxAmountCents={null}
        freeShippingThresholdCents={null}
        minimumOrderAmountCents={0}
        paymentOptions={{ card: options.card ?? false, instapay: options.instapay ?? false, vodafoneCash: false }}
      />
    </CartProvider>,
  );
  const radios = () => Array.from(utils.container.querySelectorAll<HTMLInputElement>('input[name="paymentMethod"]'));
  const change = (id: string, value: string) =>
    fireEvent.change(utils.container.querySelector<HTMLInputElement>(`#${id}`)!, { target: { value } });
  return { ...utils, radios, change };
}

describe("payment step (Group 1.3)", () => {
  it("PS-1 cash on delivery is first and pre-selected; the card is last and never pre-selected", async () => {
    const { radios } = setup({ card: true, instapay: true });
    await waitFor(() => expect(radios().length).toBe(3));
    expect(radios().map((r) => r.value)).toEqual(["COD", "INSTAPAY", "ONLINE"]);
    expect(radios()[0].checked).toBe(true);
  });

  it("PS-2 no card option at all while the card gate is closed", async () => {
    const { radios } = setup({ card: false, instapay: true });
    await waitFor(() => expect(radios().length).toBe(2));
    expect(radios().map((r) => r.value)).not.toContain("ONLINE");
    expect(screen.queryByText(/الدفع بالبطاقة/)).toBeNull();
  });

  it("PS-3 the confirm button shows the total and follows the city and the method", async () => {
    const { change } = setup({ codFeeCents: 2500 });
    const buttons = () => screen.getAllByRole("button", { name: /تأكيد الطلب/ });
    await waitFor(() => expect(buttons().length).toBeGreaterThan(0));
    // no city yet: goods + COD fee
    expect(buttons()[0].textContent).toBe(`تأكيد الطلب — ${formatEGP(130000 + 2500)}`);
    change("shippingCity", "القاهرة");
    await waitFor(() => expect(buttons()[0].textContent).toBe(`تأكيد الطلب — ${formatEGP(130000 + 6000 + 2500)}`));
    // every submit button carries the same total (desktop and the phone's sticky bar)
    for (const b of buttons()) expect(b.textContent).toBe(`تأكيد الطلب — ${formatEGP(130000 + 6000 + 2500)}`);
  });

  it("PS-4 the cash-on-delivery fee is stated before the button, and only when it applies", async () => {
    const withFee = setup({ codFeeCents: 2500 });
    expect((await screen.findByTestId("cod-fee-note")).textContent).toContain(formatEGP(2500));
    withFee.unmount();
    cleanup();
    setup({ codFeeCents: 0 });
    await screen.findAllByRole("button", { name: /تأكيد الطلب/ });
    expect(screen.queryByTestId("cod-fee-note")).toBeNull();
  });

  it("PS-5 the icons are local SVGs (no remote image anywhere in the payment section)", async () => {
    const { container } = setup({ card: true, instapay: true });
    await screen.findByText(/الدفع بالبطاقة/);
    const section = container.querySelector("fieldset:nth-of-type(2)") ?? container;
    expect(section.querySelectorAll("svg").length).toBeGreaterThanOrEqual(3);
    expect(container.querySelectorAll('img[src^="http"]').length).toBe(0);
    expect(container.innerHTML).not.toMatch(/(src|href)="https?:\/\/(?!res\.cloudinary\.com)/);
  });

  it("PS-6 the order is still sent with the chosen method (cash on delivery by default)", async () => {
    const create = vi
      .spyOn(api, "createOrder")
      .mockResolvedValue({ id: "o1", orderNumber: "RV-1", hasGuestAccess: true, paymentMethod: "COD" } as CreatedOrder);
    const { change, container } = setup({ card: true });
    await screen.findAllByRole("button", { name: /تأكيد الطلب/ });
    change("customerName", "سارة علي");
    change("shippingPhone", "01012345678");
    change("shippingAddress", "5 شارع النيل");
    change("shippingCity", "القاهرة");
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0].paymentMethod).toBe("COD");
  });
});
