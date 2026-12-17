#!/usr/bin/env node
// Performance budget (round 2): fails when the JavaScript the browser can download exceeds the budget.
// Measures gzip size of every .next/static/chunks/**/*.js after `next build` (all routes together, so it is an upper bound for any page).
// Raise BUDGET_JS_GZIP_KB on purpose, in the same PR as the change that needs it.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";

export const DEFAULT_BUDGET_KB = 260; // measured 248.7 KB (sum of per-file gzip) on 2026-12-01: 26 chunks, 802 KB raw

export function measureJsGzipKb(dir) {
  let bytes = 0;
  let files = 0;
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith(".js")) {
        bytes += gzipSync(readFileSync(p)).length;
        files += 1;
      }
    }
  };
  if (existsSync(dir)) walk(dir);
  return { kb: Math.round((bytes / 1024) * 10) / 10, files };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const budget = Number(process.env.BUDGET_JS_GZIP_KB ?? DEFAULT_BUDGET_KB);
  const { kb, files } = measureJsGzipKb(join(process.cwd(), ".next/static/chunks"));
  if (files === 0) {
    console.error("No chunks found: run `npm run build` first.");
    process.exit(2);
  }
  console.log(`JS gzip: ${kb} KB in ${files} files (budget ${budget} KB)`);
  if (kb > budget) {
    console.error(
      `Over budget by ${(kb - budget).toFixed(1)} KB. Find what grew, or raise BUDGET_JS_GZIP_KB in this change on purpose.`,
    );
    process.exit(1);
  }
}
