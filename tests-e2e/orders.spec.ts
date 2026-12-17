// STAGING ONLY. This suite places a real test order (cash on delivery) and signs in to the admin.
// It must never run against production: it is only loaded with E2E_SUITE=orders, the environment check
// refuses an undeclared target (E2E_TARGET_ENV) or a production host, and the browser may only write to
// the declared hosts (support/write-guard.ts), so a store built against another API cannot place an order there.
// It never touches the card option, so Paymob is never involved.
import { test, expect } from "@playwright/test";
import { COPY } from "../lib/copy";
import { isProductionHost } from "./support/env.mjs";
import { loadE2eEnv } from "./support/load-env";
import { installWriteGuard } from "./support/write-guard";

const env = loadE2eEnv();
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "";

test.describe.configure({ mode: "serial" });

test.describe("Staging: checkout, order lookup and admin", () => {
  let createdOrderNumber: string | null = null;

  test("1. Storefront: browse, cart, guest checkout (cash on delivery) and order lookup", async ({ page }) => {
    // Writes may only reach the declared hosts. Checked again below, right before the order is placed.
    const writeViolations = await installWriteGuard(page, {
      mode: "allow-writes-only-to",
      hosts: [...env.hosts],
    });
    const consoleErrors: string[] = [];
    const failedApi: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("response", (response) => {
      if (
        response.status() >= 400 &&
        (response.url().includes("/api/") || response.request().resourceType() === "fetch")
      ) {
        failedApi.push(`${response.status()} ${new URL(response.url()).pathname}`);
      }
    });

    await page.goto("/shop");
    await page.waitForLoadState("domcontentloaded");
    const productLinks = page.locator('a[href^="/product/"]');
    // The staging store must be seeded: an empty store is a failure here, never a pass.
    expect(await productLinks.count(), "staging store needs at least one product").toBeGreaterThan(0);

    await productLinks.first().click();
    await page.waitForURL(/\/product\/.+/);
    const addToCart = page.getByRole("button", { name: COPY.productDetails.addToCart }).first();
    await expect(addToCart, "add to cart button on the product page").toBeVisible();
    await addToCart.click();

    await page.goto("/cart");
    const checkoutLink = page.locator('a[href="/checkout"]').first();
    await expect(checkoutLink, "checkout link on /cart").toBeVisible();
    await checkoutLink.click();
    await page.waitForURL(/\/checkout/);

    const testPhone = "01000000000";
    await page.fill('input[name="customerName"]', "E2E Test");
    await page.fill('input[name="shippingPhone"]', testPhone);
    await page.fill('input[name="customerEmail"]', "e2e-test@example.com");

    const citySelect = page.locator('select[name="shippingCity"]');
    const cityLabels = async () =>
      (await citySelect.locator("option").allInnerTexts())
        .map((opt) => opt.trim())
        .filter((opt) => opt !== "" && opt !== COPY.checkoutPage.selectCity);
    // The list arrives with the page data; it is waited for, and an empty list fails the test.
    await expect
      .poll(async () => (await cityLabels()).length, { message: "at least one active shipping city in the checkout" })
      .toBeGreaterThan(0);
    await citySelect.selectOption({ label: (await cityLabels())[0] });
    await page.fill('textarea[name="shippingAddress"]', "123 E2E Test Street, Building 4, Apt 12");

    // Cash on delivery must be offered and usable on staging; the card option is never touched.
    const codOption = page.getByRole("radio", { name: new RegExp(COPY.checkoutPage.codLabel) }).first();
    await expect(codOption, "cash on delivery option").toBeEnabled();
    await codOption.check({ force: true }); // the radio is visually hidden inside its label

    // Last check before the only write: the page we are on must not be a production host (redirects).
    expect(
      isProductionHost(new URL(page.url()).hostname, env.productionHosts),
      "the checkout is on a production host: refusing to place an order",
    ).toBe(false);
    await page
      .getByRole("button", { name: /^تأكيد الطلب/ })
      .first()
      .click();
    await page.waitForURL(/\/checkout\/success/);

    const orderNumberElement = page.locator("bdi", { hasText: /RIV-/ }).first();
    await expect(orderNumberElement, "order number on the success page").toBeVisible();
    const match = (await orderNumberElement.innerText()).trim().match(/RIV-[A-Z0-9-]+/i);
    expect(match, "an order number like RIV-...").toBeTruthy();
    createdOrderNumber = match![0];

    await page.goto("/track");
    await page.fill('input[name="orderNumber"]', createdOrderNumber);
    await page.fill('input[name="phone"]', testPhone);
    await page.locator('button[type="submit"]').first().click();
    await page.waitForURL(new RegExp(`/orders/${createdOrderNumber}`));

    expect(writeViolations, "writes towards a host that was not declared for this run").toEqual([]);
    expect(consoleErrors, "console errors during the checkout flow").toEqual([]);
    expect(failedApi, "failed API calls during the checkout flow").toEqual([]);
  });

  test("2. Admin: sign in, open the sections, and see the store order", async ({ page }) => {
    // A declared skip for environments without admin access. The dedicated E2E workflow fails in its
    // preflight instead (`--admin`), so a skip can never hide a missing configuration there.
    test.skip(!env.hasAdminLogin, "ADMIN_URL / E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD are not all set");
    expect(createdOrderNumber, "test 1 must have placed the order").toBeTruthy();

    const failedApi: string[] = [];
    page.on("response", (resp) => {
      if (resp.status() >= 400 && resp.request().resourceType() === "fetch") {
        failedApi.push(`${resp.status()} ${new URL(resp.url()).pathname}`);
      }
    });

    // The welcome tour covers the screen on a first login; a person closes it once.
    await page.addInitScript(() => localStorage.setItem("rive_admin_onboarding_seen", "true"));
    await page.goto(`${env.adminUrl}/login`);
    await page.locator('input[autocomplete="username"]').fill(adminEmail);
    await page.locator('input[type="password"]').first().fill(adminPassword);
    await page.getByRole("button", { name: /تسجيل الدخول|Log In/i }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    for (const section of ["orders", "products", "categories", "shipping-zones", "coupons", "customers"]) {
      failedApi.length = 0;
      await page.goto(`${env.adminUrl}/dashboard/${section}`);
      await expect(page.locator("main h1, main h2").first(), `/dashboard/${section} heading`).toBeVisible({
        timeout: 30_000,
      });
      await page.waitForLoadState("networkidle");
      expect(failedApi, `failed API calls on /dashboard/${section}`).toEqual([]);
    }

    await page.goto(`${env.adminUrl}/dashboard/orders`);
    await expect(page.getByText(createdOrderNumber!).first(), "store order visible in the dashboard").toBeVisible({
      timeout: 30_000,
    });
  });
});
