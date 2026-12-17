// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CART_STORAGE_KEY, type CartItem } from "@/lib/cart";
import { CartProvider, useCart } from "@/components/cart-context";
import { CartDrawer } from "@/components/cart-drawer";
import { CheckoutForm } from "@/components/checkout-form";
import { Header } from "@/components/header";
import type { ShippingZone } from "@/lib/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);
beforeEach(() => window.localStorage.clear());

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

function renderForm() {
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [item] }));
  return render(
    <CartProvider>
      <CheckoutForm
        zones={zones}
        codEnabled
        codFeeCents={1000}
        codMaxAmountCents={null}
        freeShippingThresholdCents={null}
        minimumOrderAmountCents={0}
        paymentOptions={{ card: false, instapay: false, vodafoneCash: false }}
      />
    </CartProvider>,
  );
}

describe("P3-7-S4-9: checkout fields", () => {
  it("have autocomplete hints (WCAG 1.3.5)", () => {
    const { container } = renderForm();
    const ac = (id: string) => container.querySelector(`#${id}`)?.getAttribute("autocomplete");
    expect(ac("customerName")).toBe("name");
    expect(ac("shippingPhone")).toBe("tel");
    expect(ac("customerEmail")).toBe("email");
    expect(ac("shippingAddress")).toBe("street-address");
    expect(ac("shippingCity")).toBe("address-level2");
  });

  it("an invalid field is marked aria-invalid and linked to its error text (WCAG 3.3.1)", async () => {
    const { container } = renderForm();
    fireEvent.submit(container.querySelector("form")!);
    const input = container.querySelector("#customerName")!;
    await screen.findByText("الاسم يجب أن يكون بين 2 و120 حرفًا");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const describedBy = input.getAttribute("aria-describedby")!;
    expect(container.querySelector(`#${describedBy}`)?.textContent).toBe("الاسم يجب أن يكون بين 2 و120 حرفًا");
    // a valid field is not flagged
    expect(container.querySelector("#notes")!.getAttribute("aria-invalid")).not.toBe("true");
  });
});

function OpenCartButton() {
  const { openCart } = useCart();
  return (
    <button type="button" onClick={openCart}>
      افتح السلة
    </button>
  );
}

describe("P3-7-S4-9: cart drawer is a real dialog", () => {
  it("has dialog semantics, moves focus in, closes on Escape and returns focus to the trigger", () => {
    render(
      <CartProvider>
        <OpenCartButton />
        <CartDrawer />
      </CartProvider>,
    );
    const trigger = screen.getByText("افتح السلة");
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe("P3-7-S4-9: mobile menu is a real dialog", () => {
  it("opens as a dialog, closes on Escape and returns focus to the menu button", () => {
    render(
      <CartProvider>
        <Header settings={null} categories={[]} />
      </CartProvider>,
    );
    const open = screen.getByLabelText("افتح القائمة");
    open.focus();
    fireEvent.click(open);
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(open);
  });
});
