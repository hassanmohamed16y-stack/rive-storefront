#!/usr/bin/env node
// B1 helper: a tiny fixture backend (GET only) with 3 invented products so axe can see product cards, the product page and the cart
// with items. Invented data, no images (the UI shows its placeholder). NOT a test of the real backend. Usage: node scripts/a11y-fixture-api.mjs <port>
import { createServer } from "node:http";

const port = Number(process.argv[2] || 4598);
const cat = { name: "فساتين", slug: "dresses" };
const mk = (i, price, compare) => ({
  id: `fx-product-${i}`,
  titleAr: `منتج تجريبي ${i}`,
  slug: `fixture-${i}`,
  price,
  compareAtPrice: compare,
  shortDescription: "وصف قصير للاختبار",
  descriptionAr: "وصف أطول للمنتج التجريبي يظهر في صفحة المنتج.",
  category: cat,
  images: [],
  variants: [
    { id: `fx-variant-${i}-a`, sku: `FX-${i}-A`, color: "#222222", size: "M", price, stock: 5 },
    { id: `fx-variant-${i}-b`, sku: `FX-${i}-B`, color: "#aa5555", size: "L", price, stock: 0 },
  ],
});
const products = [mk(1, "450.00", null), mk(2, "600.00", "750.00"), mk(3, "300.00", null)];
const settings = {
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
const page = (data) => ({ data, meta: { page: 1, limit: 20, total: data.length, totalPages: 1 } });

createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("x-ci-stub", "build-only"); // the E2E suites refuse any backend that sends this header
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.statusCode = 405;
    return res.end("{}");
  }
  const path = new URL(req.url ?? "/", "http://fixture").pathname;
  if (path.endsWith("/settings/site/public")) return res.end(JSON.stringify(settings));
  if (path.endsWith("/shipping-zones"))
    return res.end(JSON.stringify([{ id: "z1", cityLabel: "القاهرة", price: "50.00", estimatedDays: 2 }]));
  if (path.endsWith("/categories")) return res.end(JSON.stringify([{ id: "c1", ...cat, productCount: 3 }]));
  const one = /\/products\/([^/]+)$/.exec(path);
  if (one) {
    const p = products.find((x) => x.slug === decodeURIComponent(one[1]));
    if (p) return res.end(JSON.stringify(p));
    res.statusCode = 404;
    return res.end(JSON.stringify({ message: "not found" }));
  }
  if (path.endsWith("/products")) return res.end(JSON.stringify(page(products)));
  if (path.includes("/collections/") || path.includes("/static-pages/")) {
    res.statusCode = 404;
    return res.end("{}");
  }
  res.end(JSON.stringify(page([])));
}).listen(port, "127.0.0.1", () => console.log(`a11y fixture API on 127.0.0.1:${port}`));
