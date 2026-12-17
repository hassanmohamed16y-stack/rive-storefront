// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CART_STORAGE_KEY, type CartItem } from "@/lib/cart";
import { CartBadge } from "@/components/cart-badge";
import { CartProvider, useCart } from "@/components/cart-context";
import { CartView } from "@/components/cart-view";

afterEach(cleanup);
beforeEach(() => {
  window.localStorage.clear();
});

const baseItem: Omit<CartItem, "quantity"> = {
  variantId: "v1",
  productId: "p1",
  slug: "dress",
  name: "فستان",
  imageUrl: "https://res.cloudinary.com/demo/image/upload/dress.jpg",
  size: "M",
  colorHex: "#000000",
  unitPriceCents: 19999,
  maxStock: 3,
};

function seedCart(items: CartItem[]) {
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items }));
}

function AddButton({ item }: { item: Omit<CartItem, "quantity"> }) {
  const { add } = useCart();
  return (
    <button type="button" onClick={() => add(item)}>
      أضف للسلة
    </button>
  );
}

function renderCart(children?: React.ReactNode) {
  return render(
    <CartProvider>
      <CartBadge />
      <CartView freeShippingThresholdCents={100000} minimumOrderAmountCents={10000} />
      {children}
    </CartProvider>,
  );
}

describe("cart components", () => {
  it("adds an item and merges quantities for the same variant", () => {
    renderCart(<AddButton item={baseItem} />);
    const addButton = screen.getByRole("button", { name: "أضف للسلة" });
    fireEvent.click(addButton);
    fireEvent.click(addButton);
    expect(screen.getByTestId("quantity-v1").textContent).toBe("2");
    expect(screen.getByTestId("cart-count").textContent).toBe("2");
  });

  it("clamps the quantity to the available stock", () => {
    seedCart([{ ...baseItem, quantity: 2 }]);
    renderCart();
    const increase = screen.getByRole("button", { name: "زيادة الكمية" });
    fireEvent.click(increase);
    expect(screen.getByTestId("quantity-v1").textContent).toBe("3");
    // maxStock=3 reached: the increase button is disabled and clicks are no-ops.
    expect((increase as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(increase);
    expect(screen.getByTestId("quantity-v1").textContent).toBe("3");
  });

  it("removes an item and shows the empty state", () => {
    seedCart([{ ...baseItem, quantity: 1 }]);
    renderCart();
    fireEvent.click(screen.getByRole("button", { name: "حذف فستان" }));
    expect(screen.getByText("سلتك فارغة")).toBeTruthy();
  });

  it("shows the subtotal and minimum-order alert", () => {
    seedCart([{ ...baseItem, unitPriceCents: 5000, quantity: 1 }]);
    renderCart();
    expect(screen.getByTestId("cart-subtotal").textContent).toBeTruthy();
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("shows the free-shipping progress bar", () => {
    seedCart([{ ...baseItem, unitPriceCents: 50000, quantity: 1 }]);
    renderCart();
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("50");
  });
});
