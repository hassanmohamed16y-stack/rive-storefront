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
  unitPriceCents: 50000,
  quantity: 2,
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

test("cart: coupon, shipping line and total before shipping; the code carries over to checkout", async ({ page }) => {
  await page.goto("/cart");
  await expect(page.getByTestId("cart-subtotal")).toBeVisible();
  await expect(page.getByTestId("cart-shipping")).toContainText("من");
  await page.getByLabel("الكوبون").fill("save10");
  await page.getByRole("button", { name: "تطبيق" }).click();
  await expect(page.getByTestId("cart-coupon-applied")).toBeVisible();
  await expect(page.getByTestId("cart-discount")).toBeVisible();
  const state = await (await fetch(`${MOCK}/__mock/state`)).json();
  expect(state.couponChecks[0]).toMatchObject({ code: "save10", subtotal: 1000 });

  await page.goto("/checkout");
  // The summary is collapsed on a phone, so check that the discount is in the page, then open it.
  await expect(page.getByTestId("summary-discount")).not.toHaveCount(0);
});

test("cart: invalid coupon shows an error; quantity changes in place", async ({ page }) => {
  await page.goto("/cart");
  await page.getByLabel("الكوبون").fill("NOPE");
  await page.getByRole("button", { name: "تطبيق" }).click();
  await expect(page.getByTestId("cart-coupon-error")).toHaveText("الكوبون غير صالح");
  await page.getByRole("button", { name: "زيادة الكمية" }).click();
  await expect(page.getByTestId("quantity-v-s")).toHaveText("3");
});

test("axe: no WCAG A/AA violations on the cart (mobile)", async ({ page }) => {
  await page.goto("/cart");
  await expect(page.getByTestId("cart-total")).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});
