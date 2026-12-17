#!/usr/bin/env node
// B1: runs axe-core (WCAG 2.1 A/AA + best practices) on storefront routes in a phone-sized Chromium and prints the violations.
//   CHROMIUM_PATH=/path/to/chromium node scripts/a11y-axe.mjs http://127.0.0.1:3099 [/ /shop ...]
// Exit code 1 when any violation of impact "serious" or "critical" is found (or 2 when no route could be checked).
// axe finds roughly a third of accessibility problems: a clean run is not a promise of compliance (no screen-reader or keyboard test here).
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const base = process.argv[2] ?? "http://127.0.0.1:3099";
const routes =
  process.argv.length > 3
    ? process.argv.slice(3)
    : [
        "/",
        "/shop",
        "/categories",
        "/collections",
        "/cart",
        "/checkout",
        "/track",
        "/about",
        "/contact",
        "/search",
        "/offers",
        "/under-200",
        "/product/fixture-1",
        "/pages/privacy",
        "/pages/faq",
        "/pages/return-policy",
        "/pages/size-guide",
        "/pages/discreet-packaging",
        "/this-page-does-not-exist",
      ];

const browser = await chromium.launch({
  args: ["--no-sandbox"],
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
let blocking = 0;
let checked = 0;
const all = [];
for (const route of routes) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  try {
    const res = await page.goto(base + route, { waitUntil: "load", timeout: 60000 });
    if (!res || res.status() >= 500) throw new Error(`HTTP ${res?.status()}`);
    await page.waitForTimeout(800);
    await page.evaluate(axeSource);
    const result = await page.evaluate(() =>
      // eslint-disable-next-line no-undef
      axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] },
      }),
    );
    checked++;
    for (const v of result.violations) {
      if (v.impact === "serious" || v.impact === "critical") blocking++;
      all.push({
        route,
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.length,
        help: v.help,
        sample: v.nodes[0]?.target?.join(" ") ?? "",
      });
    }
  } catch (e) {
    console.error(`${route}: could not be checked (${e instanceof Error ? e.message : e})`);
  }
  await ctx.close();
}
await browser.close();
console.log(`checked ${checked}/${routes.length} routes, ${all.length} violation groups, ${blocking} serious/critical`);
if (all.length) console.table(all);
process.exit(checked === 0 ? 2 : blocking > 0 ? 1 : 0);
