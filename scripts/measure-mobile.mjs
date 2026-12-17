#!/usr/bin/env node
// T12: measures the storefront like a phone on a slow network. Needs a running store (`next start`) and Chromium (Playwright).
//   node scripts/measure-mobile.mjs http://127.0.0.1:3099 [/ /shop /cart ...]
// Profile "slow 4G": 1.6 Mbit/s down, 750 kbit/s up, 150 ms RTT (Lighthouse "mobile" preset), CPU 4x slower, 390x844 phone, cold cache.
// Prints one row per route: requests, transferred KB (js / css / img / font / total), FCP, LCP, CLS, total blocking time proxy.
// Numbers come from the machine you run it on: compare before/after on the SAME machine, do not treat them as a production figure.
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://127.0.0.1:3099";
const routes =
  process.argv.length > 3 ? process.argv.slice(3) : ["/", "/shop", "/categories", "/cart", "/checkout", "/track"];
const PROFILE = { latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };

const kb = (n) => (n / 1024).toFixed(1);
const browser = await chromium.launch({
  args: ["--no-sandbox"],
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
const rows = [];
for (const route of routes) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, ...PROFILE });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const bytes = { js: 0, css: 0, img: 0, font: 0, other: 0 };
  let requests = 0;
  cdp.on("Network.responseReceived", (e) => (e.response.encodedDataLength, requests++));
  const types = new Map();
  cdp.on("Network.responseReceived", (e) => types.set(e.requestId, e.type));
  cdp.on("Network.loadingFinished", (e) => {
    const t = types.get(e.requestId);
    const k =
      t === "Script" ? "js" : t === "Stylesheet" ? "css" : t === "Image" ? "img" : t === "Font" ? "font" : "other";
    bytes[k] += e.encodedDataLength;
  });
  await page.addInitScript(() => {
    window.__m = { lcp: 0, cls: 0, fcp: 0, longMs: 0 };
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__m.lcp = e.startTime))).observe({
      type: "largest-contentful-paint",
      buffered: true,
    });
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => !e.hadRecentInput && (window.__m.cls += e.value)),
    ).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => e.name === "first-contentful-paint" && (window.__m.fcp = e.startTime)),
    ).observe({ type: "paint", buffered: true });
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => (window.__m.longMs += Math.max(0, e.duration - 50))),
    ).observe({ type: "longtask", buffered: true });
  });
  const t0 = Date.now();
  await page.goto(base + route, { waitUntil: "load", timeout: 120000 });
  await page.waitForTimeout(2500);
  const m = await page.evaluate(() => window.__m);
  const total = Object.values(bytes).reduce((a, b) => a + b, 0);
  rows.push({
    route,
    requests,
    js: kb(bytes.js),
    css: kb(bytes.css),
    img: kb(bytes.img),
    font: kb(bytes.font),
    total: kb(total),
    fcp: Math.round(m.fcp),
    lcp: Math.round(m.lcp),
    cls: m.cls.toFixed(3),
    tbt: Math.round(m.longMs),
    loadMs: Date.now() - t0,
  });
  await ctx.close();
}
await browser.close();
console.table(rows);
