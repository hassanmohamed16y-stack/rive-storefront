import { expect, test } from "@playwright/test";
import { axeViolations } from "./support/axe";

const MOCK = "http://127.0.0.1:4610";
const cartItem = {
  variantId: "v-s",
  productId: "p1",
  slug: "silk-nightgown",
  name: "قميص نوم حرير",
  imageUrl: "https://res.cloudinary.com/demo/image/upload/x.jpg",
  size: "S",
  colorHex: "#111111",
  unitPriceCents: 130000,
  quantity: 1,
  maxStock: 5,
};

test.beforeEach(async ({ page }) => {
  await fetch(`${MOCK}/__mock/reset`);
  await page.addInitScript((item) => {
    if (!window.localStorage.getItem("rive-cart-v1")) {
      window.localStorage.setItem("rive-cart-v1", JSON.stringify({ items: [item] }));
    }
  }, cartItem);
});

test("payment step: cash on delivery first and selected, no card option while the gate is closed, button shows the total", async ({
  page,
}) => {
  await page.goto("/checkout");
  const radios = page.locator('input[name="paymentMethod"]');
  await expect(radios.first()).toBeChecked();
  await expect(radios.first()).toHaveAttribute("value", "COD");
  await expect(page.getByText(/الدفع بالبطاقة/)).toHaveCount(0);
  await page.locator("#shippingCity").selectOption("القاهرة");
  const confirm = page.getByRole("button", { name: /^تأكيد الطلب — / }).first();
  await expect(confirm).toContainText(/١٬?٣٦٠|1,?360/);
});

test("placing a cash-on-delivery order sends it to the backend with the chosen method", async ({ page }) => {
  await page.goto("/checkout");
  await page.locator("#customerName").fill("سارة علي");
  await page.locator("#shippingPhone").fill("01012345678");
  await page.locator("#shippingAddress").fill("5 شارع النيل");
  await page.locator("#shippingCity").selectOption("القاهرة");
  await page
    .getByRole("button", { name: /^تأكيد الطلب — / })
    .first()
    .click();
  await expect.poll(async () => (await (await fetch(`${MOCK}/__mock/state`)).json()).orders.length).toBe(1);
  const state = await (await fetch(`${MOCK}/__mock/state`)).json();
  expect(state.orders[0].body).toMatchObject({ paymentMethod: "COD", shippingCity: "القاهرة" });
  // The body never carries prices: the backend computes them.
  expect(JSON.stringify(state.orders[0].body)).not.toMatch(/totalAmount|unitPrice/);
});

test("axe: no WCAG A/AA violations on the checkout page (mobile)", async ({ page }) => {
  await page.goto("/checkout");
  await expect(page.locator('input[name="paymentMethod"]').first()).toBeChecked();
  expect(await axeViolations(page)).toEqual([]);
});
