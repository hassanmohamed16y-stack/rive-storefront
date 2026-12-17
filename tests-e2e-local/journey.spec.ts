// LOCAL STACK ONLY (see playwright.local.config.ts). Guest-checkout journey against the real backend, database, store, admin and Caddy
// started by rive-backend/deploy/local-stack.sh. Nothing real is contacted: cash on delivery only, the card gate stays closed.
// Data it needs (an Arabic product, a shipping zone, an open store) is created through the admin API of that throw-away stack, never committed.
import { readFileSync } from "node:fs";
import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

const D = process.env.RIVE_LOCAL_DOMAIN ?? "rive.test";
const API = `https://api.${D}/api/v1`;
const ADMIN = `https://admin.${D}`;
const ENV_FILE =
  process.env.RIVE_ENV_FILE ?? `${process.env.RIVE_STACK_ROOT ?? `${process.env.HOME}/stack`}/rive-backend/deploy/.env`;
const envValue = (k: string) => (readFileSync(ENV_FILE, "utf8").match(new RegExp(`^${k}=(.*)$`, "m")) ?? [])[1] ?? "";
const PHONE = "01012345678";
const NAME_AR = "فستان سهرة حرير";
const SLUG = `journey-dress-${Date.now().toString(36)}`;

test.describe.configure({ mode: "serial" });

let api: APIRequestContext;
let token = "";
let orderNumber = "";
let orderId = "";
const adminHeaders = () => ({ authorization: `Bearer ${token}` });

test.beforeAll(async () => {
  api = await pwRequest.newContext({ ignoreHTTPSErrors: true });
  // The login route allows 5 attempts per 15 minutes per address (a security feature). One run uses 2; restart the backend container
  // (`docker restart rive-backend-1`) before running again on the same stack.
  const login = await api.post(`${API}/auth/login`, {
    data: { email: envValue("SEED_ADMIN_EMAIL"), password: envValue("ADMIN_INITIAL_PASSWORD") },
  });
  expect(
    login.ok(),
    `owner login on the local stack (status ${login.status()}; 429 = throttled, restart rive-backend-1)`,
  ).toBeTruthy();
  token = (await login.json()).accessToken;
  // Open store, COD on, one zone, one Arabic product (labelled as local test data by its slug).
  await api.patch(`${API}/settings/site`, {
    headers: adminHeaders(),
    data: { isMaintenanceMode: false, codEnabled: true },
  });
  const zones = await (await api.get(`${API}/shipping-zones`)).json();
  if (!(Array.isArray(zones) ? zones : (zones.data ?? [])).length)
    await api.post(`${API}/shipping-zones`, {
      headers: adminHeaders(),
      data: { cityLabel: "القاهرة", price: 50, estimatedDays: 3, isActive: true },
    });
  const cat = await api.post(`${API}/categories`, {
    headers: adminHeaders(),
    data: { name: `LOCAL-TEST فساتين ${SLUG}`, slug: `local-test-dresses-${SLUG}` },
  });
  expect(cat.ok(), `create category: ${await cat.text()}`).toBeTruthy();
  const prod = await api.post(`${API}/products`, {
    headers: adminHeaders(),
    data: {
      name: NAME_AR,
      slug: SLUG,
      description: "LOCAL-TEST منتج تجريبي للرحلة",
      price: 500,
      status: "ACTIVE",
      categorySlug: (await cat.json()).slug,
      variants: [{ sku: `JR-${SLUG}`.toUpperCase(), size: "M", price: 500, stock: 20, isAvailable: true }],
    },
  });
  expect(prod.ok(), `create product: ${await prod.text()}`).toBeTruthy();
});

test.afterAll(async () => {
  await api.dispose();
});

test("1. browse: the shop lists the product and the home page loads", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.locator("body")).toBeVisible();
  // The store caches catalogue reads for 60 s (ISR) and the local stack has no revalidate hook, so a brand-new product can take up to a minute.
  await expect
    .poll(
      async () => {
        await page.goto("/shop");
        return page.locator(`a[href="/product/${SLUG}"]`).count();
      },
      { timeout: 100_000, intervals: [3_000] },
    )
    .toBeGreaterThan(0);
});

test("2. search in Arabic (plain word, with diacritics, other alef/yaa spellings)", async ({ page }) => {
  for (const q of ["فستان", "فُسْتَان", "حرير", "سهره"]) {
    await page.goto(`/shop?search=${encodeURIComponent(q)}`);
    await expect(page.locator(`a[href="/product/${SLUG}"]`).first(), `search "${q}"`).toBeVisible({ timeout: 30_000 });
  }
  await page.goto(`/shop?search=${encodeURIComponent("لا-يوجد-منتج-بهذا-الاسم")}`);
  await expect(page.locator(`a[href="/product/${SLUG}"]`)).toHaveCount(0);
});

test("3. product page, cart, review step, payment step (COD), place order as a guest", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  await page.goto(`/product/${SLUG}`);
  await expect(page.getByRole("heading", { name: NAME_AR }).first()).toBeVisible();
  const size = page.getByRole("button", { name: /^M$/ }).first();
  if (await size.count()) await size.click();
  await page.getByRole("button", { name: "أضف للسلة" }).first().click();

  await page.goto("/cart");
  await expect(page.getByText(NAME_AR).first()).toBeVisible();
  await page.locator('a[href="/checkout"]').first().click();
  await page.waitForURL(/\/checkout/);

  await page.fill('input[name="customerName"]', "سارة علي");
  await page.fill('input[name="shippingPhone"]', PHONE);
  await page.fill('textarea[name="shippingAddress"]', "5 شارع النيل، المعادي");
  const city = page.locator('select[name="shippingCity"]');
  await expect.poll(async () => (await city.locator("option").count()) > 1, { timeout: 30_000 }).toBeTruthy();
  await city.selectOption({ index: 1 });

  // Payment step: COD is offered and selected; the card option is not on the page while the gate is closed.
  const radios = page.locator('input[name="paymentMethod"]');
  await expect(radios.first()).toHaveAttribute("value", "COD");
  await expect(radios.first()).toBeChecked();
  await expect(radios).toHaveCount(1);
  await expect(page.getByText(/الدفع بالبطاقة/)).toHaveCount(0);

  await page
    .getByRole("button", { name: /^تأكيد الطلب/ })
    .first()
    .click();
  await page.waitForURL(/\/checkout\/success/, { timeout: 60_000 });
  const num = page.locator("bdi", { hasText: /RIV-/ }).first();
  await expect(num).toBeVisible();
  orderNumber = ((await num.innerText()).match(/RIV-[A-Z0-9-]+/i) ?? [""])[0];
  expect(orderNumber).toMatch(/^RIV-/);
  expect(consoleErrors, "console errors during the guest journey").toEqual([]);
});

test("4. the customer can look the order up with number + phone (no account)", async ({ page }) => {
  await page.goto("/track");
  await page.fill('input[name="orderNumber"]', orderNumber);
  await page.fill('input[name="phone"]', PHONE);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL(new RegExp(`/orders/${orderNumber}`));
});

test("5. the order appears in the admin dashboard (browser, signed in)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("rive_admin_onboarding_seen", "true"));
  await page.goto(`${ADMIN}/login`);
  await page.locator('input[autocomplete="username"]').fill(envValue("SEED_ADMIN_EMAIL"));
  await page.locator('input[type="password"]').first().fill(envValue("ADMIN_INITIAL_PASSWORD"));
  await page.getByRole("button", { name: /تسجيل الدخول|Log In/i }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
  await page.goto(`${ADMIN}/dashboard/orders`);
  await expect(page.getByText(orderNumber).first()).toBeVisible({ timeout: 30_000 });
});

test("6. staff: confirm, ship, deliver, cash collected; the customer sees the new status", async ({ page }) => {
  const list = await (await api.get(`${API}/admin/orders?search=${orderNumber}`, { headers: adminHeaders() })).json();
  const found = (list.data ?? list.items ?? list)[0];
  orderId = found.id;
  expect(found.orderNumber).toBe(orderNumber);
  expect(found.paymentMethod).toBe("COD");
  for (const status of ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"]) {
    const r = await api.patch(`${API}/admin/orders/${orderId}/status`, { headers: adminHeaders(), data: { status } });
    expect(r.ok(), `status ${status}: ${await r.text()}`).toBeTruthy();
  }
  const cod = await api.patch(`${API}/admin/orders/${orderId}/cod-collected`, { headers: adminHeaders(), data: {} });
  expect(cod.ok(), `cod-collected: ${await cod.text()}`).toBeTruthy();

  await page.goto("/track");
  await page.fill('input[name="orderNumber"]', orderNumber);
  await page.fill('input[name="phone"]', PHONE);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL(new RegExp(`/orders/${orderNumber}`));
  await expect(page.getByText(/تم التوصيل|تم التسليم|DELIVERED/).first()).toBeVisible({ timeout: 30_000 });
});

test("7. return request, receive, inspect, approve, then the refund is recorded (cash returned outside the system)", async () => {
  const ret = await api.post(`${API}/admin/returns`, {
    headers: adminHeaders(),
    data: { order: orderNumber, type: "RETURN", reason: "LOCAL-TEST: wrong size" },
  });
  expect(ret.ok(), `create return: ${await ret.text()}`).toBeTruthy();
  const rid = (await ret.json()).id;
  for (const [step, data] of [
    ["receive", {}],
    ["inspect", { result: "PASSED", note: "LOCAL-TEST item is fine" }],
    ["approve", { note: "LOCAL-TEST approved" }],
  ] as const) {
    const r = await api.post(`${API}/admin/returns/${rid}/${step}`, { headers: adminHeaders(), data });
    expect(r.ok(), `${step}: ${await r.text()}`).toBeTruthy();
  }
  const refunded = await api.patch(`${API}/admin/orders/${orderId}/status`, {
    headers: adminHeaders(),
    data: { status: "REFUNDED" },
  });
  expect(refunded.ok(), `refund: ${await refunded.text()}`).toBeTruthy();
  const after = await (await api.get(`${API}/admin/orders/${orderId}`, { headers: adminHeaders() })).json();
  expect(after.status).toBe("REFUNDED");
  expect(after.paymentStatus).toBe("REFUNDED");
  const logs = await api.get(`${API}/admin/audit-logs?entityId=${orderId}`, { headers: adminHeaders() });
  expect(logs.ok(), "audit log query").toBeTruthy();
  expect(JSON.stringify(await logs.json())).toContain("order.manual-refund-recorded");
});

test("8. registration is closed and guest checkout never needed an account", async ({ page }) => {
  const reg = await api.post(`${API}/auth/register`, {
    data: { fullName: "Test User", email: "journey@example.test", password: "Abcdef123456!" },
  });
  expect(reg.status()).toBe(403);
  expect((await reg.json()).code).toBe("REGISTRATION_CLOSED");
  for (const path of ["/register", "/signup", "/login", "/account"]) {
    const r = await page.goto(path);
    expect(r?.status(), `${path} must not exist in the store`).toBe(404);
  }
});

test("9. the card option is refused by the API while the gate is closed", async () => {
  const prods = await (await api.get(`${API}/products?search=${encodeURIComponent("فستان")}`)).json();
  const p = (prods.data ?? prods.items ?? prods).find((x: { slug: string }) => x.slug === SLUG);
  const variantId = p.variants[0].id;
  const r = await api.post(`${API}/orders`, {
    data: {
      customerName: "سارة علي",
      shippingPhone: "01099998888",
      shippingAddress: "5 شارع النيل",
      shippingCity: "القاهرة",
      paymentMethod: "ONLINE",
      items: [{ productVariantId: variantId, quantity: 1 }],
    },
  });
  expect(r.status()).toBeGreaterThanOrEqual(400);
  expect(r.status()).toBeLessThan(500);
  expect(JSON.stringify(await r.json())).toMatch(/PAYMOB_CARD_PAYMENTS_DISABLED|CARD/i);
});
