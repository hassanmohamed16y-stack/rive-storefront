// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CART_STORAGE_KEY, type CartItem } from "@/lib/cart";
import { COUPON_STORAGE_KEY } from "@/lib/coupon-storage";
import { formatEGP } from "@/lib/money";
import { CartProvider } from "@/components/cart-context";
import { CartView } from "@/components/cart-view";
import { CheckoutForm } from "@/components/checkout-form";
import * as api from "@/lib/api";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(cleanup);
beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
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
  quantity: 2,
  maxStock: 5,
};
const seed = () => window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [item] }));
const valid = (amount: number) => ({ valid: true, discountAmount: amount, coupon: { code: "SAVE10" } });

function renderCart(props: Partial<React.ComponentProps<typeof CartView>> = {}) {
  seed();
  return render(
    <CartProvider>
      <CartView freeShippingThresholdCents={null} minimumOrderAmountCents={0} {...props} />
    </CartProvider>,
  );
}

describe("cart review step (Group 1.2)", () => {
  it("CR-1 a coupon is applied from the cart: discount, total before shipping, and the code is kept for checkout", async () => {
    const spy = vi.spyOn(api, "validateCoupon").mockResolvedValue(valid(60));
    renderCart();
    fireEvent.change(await screen.findByLabelText("الكوبون"), { target: { value: "save10" } });
    fireEvent.click(screen.getByRole("button", { name: "تطبيق" }));
    await screen.findByTestId("cart-coupon-applied");
    expect(spy).toHaveBeenCalledWith("save10", 600); // subtotal in pounds: 2 x 300
    expect(screen.getByTestId("cart-discount").textContent).toContain(formatEGP(6000));
    expect(screen.getByTestId("cart-total").textContent).toBe(formatEGP(54000));
    expect(window.sessionStorage.getItem(COUPON_STORAGE_KEY)).toBe("save10");
  });

  it("CR-2 an invalid coupon shows an error and keeps nothing", async () => {
    vi.spyOn(api, "validateCoupon").mockResolvedValue({ valid: false, discountAmount: 0, coupon: null });
    renderCart();
    fireEvent.change(await screen.findByLabelText("الكوبون"), { target: { value: "NOPE" } });
    fireEvent.click(screen.getByRole("button", { name: "تطبيق" }));
    expect((await screen.findByTestId("cart-coupon-error")).textContent).toBe("الكوبون غير صالح");
    expect(screen.queryByTestId("cart-discount")).toBeNull();
    expect(window.sessionStorage.getItem(COUPON_STORAGE_KEY)).toBeNull();
  });

  it("CR-3 a network failure is reported and the cart stays usable", async () => {
    vi.spyOn(api, "validateCoupon").mockRejectedValue(new Error("down"));
    renderCart();
    fireEvent.change(await screen.findByLabelText("الكوبون"), { target: { value: "SAVE10" } });
    fireEvent.click(screen.getByRole("button", { name: "تطبيق" }));
    expect((await screen.findByTestId("cart-coupon-error")).textContent).toContain("تعذر التحقق");
    expect(screen.getByRole("link", { name: "إتمام الطلب" })).toBeTruthy();
  });

  it("CR-4 a code kept earlier in the tab is checked again when the cart opens, and again after the quantity changes", async () => {
    window.sessionStorage.setItem(COUPON_STORAGE_KEY, "SAVE10");
    const spy = vi.spyOn(api, "validateCoupon").mockImplementation(async (_c, subtotal) => valid(subtotal / 10));
    renderCart();
    await screen.findByTestId("cart-coupon-applied");
    expect(spy).toHaveBeenCalledWith("SAVE10", 600);
    fireEvent.click(screen.getByRole("button", { name: "تقليل الكمية" }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith("SAVE10", 300));
    await waitFor(() => expect(screen.getByTestId("cart-total").textContent).toBe(formatEGP(27000)));
  });

  it("CR-5 shipping line: from-price by city, free once the threshold is met, otherwise 'worked out at checkout'", async () => {
    const { unmount } = renderCart({ shippingFromCents: 6000 });
    expect((await screen.findByTestId("cart-shipping")).textContent).toContain("من");
    expect(screen.getByTestId("cart-shipping").textContent).toContain(formatEGP(6000));
    unmount();
    const free = renderCart({ shippingFromCents: 6000, freeShippingThresholdCents: 50000 });
    expect((await screen.findByTestId("cart-shipping")).textContent).toBe("مجاني");
    free.unmount();
    renderCart({ shippingFromCents: null });
    expect((await screen.findByTestId("cart-shipping")).textContent).toBe("الشحن يُحسب عند إتمام الطلب");
  });

  it("CR-6 the returns policy link shows only when the owner's page exists", async () => {
    const withPage = renderCart({ returnPolicyAvailable: true });
    expect((await screen.findByTestId("cart-return-policy")).getAttribute("href")).toBe("/pages/return-policy");
    withPage.unmount();
    renderCart({ returnPolicyAvailable: false });
    await screen.findByTestId("cart-total");
    expect(screen.queryByTestId("cart-return-policy")).toBeNull();
  });

  it("CR-7 quantity and removal work in place", async () => {
    renderCart();
    fireEvent.click(await screen.findByRole("button", { name: "زيادة الكمية" }));
    expect(screen.getByTestId("quantity-v1").textContent).toBe("3");
    fireEvent.click(screen.getByRole("button", { name: "حذف روب" }));
    expect(await screen.findByText("سلتك فارغة")).toBeTruthy();
  });

  it("CR-8 the drawer stays compact: no coupon field there", async () => {
    renderCart({ isDrawer: true });
    await screen.findByTestId("cart-subtotal");
    expect(screen.queryByLabelText("الكوبون")).toBeNull();
  });

  it("CR-9 the checkout page picks up the code kept by the cart and asks the backend again", async () => {
    window.sessionStorage.setItem(COUPON_STORAGE_KEY, "SAVE10");
    const spy = vi.spyOn(api, "validateCoupon").mockResolvedValue(valid(60));
    seed();
    render(
      <CartProvider>
        <CheckoutForm
          zones={[{ id: "z1", cityLabel: "القاهرة", price: "50.00", estimatedDays: 2 }]}
          codEnabled
          codFeeCents={1000}
          codMaxAmountCents={null}
          freeShippingThresholdCents={null}
          minimumOrderAmountCents={0}
          paymentOptions={{ card: false, instapay: false, vodafoneCash: false }}
        />
      </CartProvider>,
    );
    await waitFor(() => expect(screen.getAllByTestId("summary-discount").length).toBeGreaterThan(0));
    expect(spy).toHaveBeenCalledWith("SAVE10", 600);
  });
});
