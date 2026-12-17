#!/usr/bin/env node
// A tiny stand-in for the backend, used ONLY so `next build` can prerender pages in CI
// (pages fetch the API while they are built). It tests nothing about the real backend and
// answers GET requests only. Every response carries the header "x-ci-stub: build-only", and the E2E
// suites fail when they see it, so the stub can never stand in for the real backend in a test. Usage: node scripts/ci-stub-api.mjs <port>
import { createServer } from "node:http";

const port = Number(process.argv[2] || 4599);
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
const empty = { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } };

createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("x-ci-stub", "build-only");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.statusCode = 405;
    return res.end(JSON.stringify({ message: "the CI stub answers GET only" }));
  }
  const path = new URL(req.url ?? "/", "http://stub").pathname;
  if (path.endsWith("/settings/site/public")) return res.end(JSON.stringify(settings));
  if (path.endsWith("/shipping-zones")) return res.end(JSON.stringify([]));
  if (path.endsWith("/categories")) return res.end(JSON.stringify([]));
  if (path.includes("/products/") || path.includes("/collections/")) {
    res.statusCode = 404;
    return res.end(JSON.stringify({ message: "not found" }));
  }
  res.end(JSON.stringify(empty));
}).listen(port, "127.0.0.1", () => console.log(`CI stub API on 127.0.0.1:${port}`));
