#!/usr/bin/env node
// A mock of the backend for the browser tests in tests-e2e-mock/ (UNCONFIRMED against the real backend: it follows the contract
// files in contracts/, not the live server). It is NOT the CI build stub and it is never used as a test of the real backend.
// Every answer carries "x-mock-api: e2e-only". State can be changed by the tests through POST /__mock/config and read back
// through GET /__mock/state. Usage: node scripts/mock-api.mjs <port>
import { createServer } from "node:http";

const port = Number(process.argv[2] || 4610);
const ORIGIN = process.env.MOCK_ALLOWED_ORIGIN || "http://127.0.0.1:3100";

const baseSettings = {
  id: "default",
  storeName: "RIVÉ",
  isMaintenanceMode: false,
  minimumOrderAmount: "0.00",
  freeShippingThreshold: null,
  codEnabled: true,
  codFee: "0.00",
  codMaxAmount: null,
  cardPaymentEnabled: false,
  cardPaymentAvailable: false,
  instapayEnabled: false,
  vodafoneCashEnabled: false,
};
const fresh = () => ({
  settings: { ...baseSettings },
  pages: {}, // slug -> { titleAr, contentAr }
  coupons: { SAVE10: { type: "PERCENT", value: 10 } },
  orders: [],
  couponChecks: [],
});
let state = fresh();

const variant = (id, size, stock) => ({
  id,
  sku: `SKU-${id}`,
  colorHex: "#111111",
  size,
  price: "500.00",
  stock,
  isAvailable: stock > 0,
});
const product = {
  id: "p1",
  name: "قميص نوم حرير",
  slug: "silk-nightgown",
  price: "500.00",
  compareAtPrice: null,
  shortDescription: "حرير ناعم",
  description: "وصف المنتج",
  category: { name: "قمصان نوم", slug: "nightgowns" },
  images: [],
  variants: [variant("v-s", "S", 5), variant("v-m", "M", 0), variant("v-l", "L", 3)],
};
const products = { [product.slug]: product, "silk-nightgown-b": { ...product, id: "p2", slug: "silk-nightgown-b" } };
const zones = [{ id: "z1", cityLabel: "القاهرة", price: "60.00", estimatedDays: 2 }];

const readBody = (req) =>
  new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });

createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("x-mock-api", "e2e-only");
  res.setHeader("Access-Control-Allow-Origin", ORIGIN);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader(
    "Access-Control-Allow-Headers",
    String(req.headers["access-control-request-headers"] ?? "content-type"),
  );
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }
  const path = new URL(req.url ?? "/", "http://mock").pathname;
  const send = (code, body) => {
    res.statusCode = code;
    res.end(JSON.stringify(body));
  };
  if (path === "/__mock/reset") {
    state = fresh();
    return send(200, { ok: true });
  }
  if (path === "/__mock/config" && req.method === "POST") {
    const b = await readBody(req);
    if (b.settings) Object.assign(state.settings, b.settings);
    if (b.pages) Object.assign(state.pages, b.pages);
    if (b.removePages) for (const s of b.removePages) delete state.pages[s];
    return send(200, { ok: true });
  }
  if (path === "/__mock/state") return send(200, state);

  const p = path.replace(/^\/api\/v1/, "");
  if (req.method === "GET") {
    if (p === "/settings/site/public") return send(200, state.settings);
    if (p === "/shipping-zones") return send(200, zones);
    if (p === "/guest-sessions/entries") return send(200, []);
    if (p === "/categories" || p === "/collections" || p === "/banners") return send(200, []);
    if (p === "/products") return send(200, { data: [product], meta: { page: 1, limit: 20, total: 1, totalPages: 1 } });
    if (p.startsWith("/products/") && products[p.slice(10)]) return send(200, products[p.slice(10)]);
    if (p.startsWith("/static-pages/")) {
      const slug = decodeURIComponent(p.slice("/static-pages/".length));
      const page = state.pages[slug];
      if (!page) return send(404, { statusCode: 404, message: "Not found" });
      return send(200, {
        id: slug,
        slug,
        isPublished: true,
        titleAr: page.titleAr ?? slug,
        contentAr: page.contentAr ?? "",
      });
    }
    return send(404, { statusCode: 404, message: "Not found" });
  }
  if (req.method === "POST") {
    const body = await readBody(req);
    if (p === "/coupons/validate") {
      state.couponChecks.push({ code: body.code, subtotal: body.subtotal });
      const c = state.coupons[String(body.code ?? "").toUpperCase()];
      if (!c) return send(200, { valid: false, discountAmount: 0, coupon: null });
      const discount = Math.min(Number(body.subtotal) || 0, ((Number(body.subtotal) || 0) * c.value) / 100);
      return send(200, { valid: true, discountAmount: discount, coupon: { code: String(body.code).toUpperCase() } });
    }
    if (p === "/orders") {
      const n = state.orders.length + 1;
      const order = {
        id: `o${n}`,
        orderNumber: `RV-${1000 + n}`,
        guestAccessToken: "t".repeat(48),
        totalAmount: "0.00",
        body,
      };
      state.orders.push(order);
      return send(201, order);
    }
    if (p.startsWith("/guest-sessions/"))
      return send(200, p.endsWith("entries") ? { count: 1 } : { cleared: 0, remaining: 0 });
  }
  if (p === "/guest-sessions/entries") return send(200, []);
  return send(404, { statusCode: 404, message: "Not found" });
}).listen(port, "127.0.0.1", () => console.log(`mock API on 127.0.0.1:${port}`));
