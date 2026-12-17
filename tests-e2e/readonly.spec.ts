// Read-only smoke checks. They only GET, and any write attempt is blocked and fails the test
// (support/write-guard.ts). Like every suite they refuse production targets (support/env.mjs).
// Orders and the admin are in orders.spec.ts.
import { test, expect } from "@playwright/test";
import { COPY } from "../lib/copy";
import { loadE2eEnv } from "./support/load-env";
import { installWriteGuard } from "./support/write-guard";

const env = loadE2eEnv();

test.describe("Read-only smoke: public API and storefront", () => {
  test("1. Public API endpoints answer", async ({ request }) => {
    // /api/v1/health needs a full_admin token on purpose (it shows server details), so it is not a public endpoint.
    const endpoints = [
      "/api/v1/categories",
      "/api/v1/products",
      "/api/v1/shipping-zones",
      "/api/v1/settings/site/public",
    ];

    const failed: string[] = [];
    for (const endpoint of endpoints) {
      try {
        const response = await request.get(`${env.apiUrl}${endpoint}`);
        if (response.headers()["x-ci-stub"])
          failed.push(`${endpoint} (answered by the CI build stub, not the real backend)`);
        else if (response.status() !== 200) failed.push(`${endpoint} (status: ${response.status()})`);
      } catch (error) {
        failed.push(`${endpoint} (${error instanceof Error ? error.name : "request failed"})`);
      }
    }
    expect(failed, `API check failed for: ${failed.join(", ")}`).toEqual([]);
  });

  test("2. Storefront pages load without console or API errors, and never write", async ({ page }) => {
    const writes = await installWriteGuard(page, { mode: "block-writes-to", hosts: env.hosts });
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

    for (const route of ["/", "/categories", "/collections", "/shop", "/offers", "/track", "/cart"]) {
      consoleErrors.length = 0;
      failedApi.length = 0;
      await page.goto(route);
      await page.waitForLoadState("domcontentloaded");
      expect(consoleErrors, `console errors on ${route}`).toEqual([]);
      expect(failedApi, `failed API calls on ${route}`).toEqual([]);
    }

    expect(writes, "write requests attempted by a read-only suite").toEqual([]);
  });

  test("3. A product page offers add-to-cart (nothing is clicked or written)", async ({ page }) => {
    const writes = await installWriteGuard(page, { mode: "block-writes-to", hosts: env.hosts });
    await page.goto("/shop");
    await page.waitForLoadState("domcontentloaded");
    const productLinks = page.locator('a[href^="/product/"]');
    // A declared, visible skip: an empty store has no product page to check.
    test.skip((await productLinks.count()) === 0, "the store has no products yet: product pages cannot be checked");

    await productLinks.first().click();
    await page.waitForURL(/\/product\/.+/);
    await expect(
      page.getByRole("button", { name: COPY.productDetails.addToCart }).first(),
      "add to cart button on the product page",
    ).toBeVisible();

    expect(writes, "write requests attempted by a read-only suite").toEqual([]);
  });
});
