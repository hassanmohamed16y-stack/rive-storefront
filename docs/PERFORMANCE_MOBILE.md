# Mobile performance on slow networks (T12)

Tool: `scripts/measure-mobile.mjs` (Playwright + Chromium; start the store with `next start`, then
`CHROMIUM_PATH=/path/to/chromium node scripts/measure-mobile.mjs http://127.0.0.1:3099 / /shop /cart`).
Profile: 390x844 phone, 1.6 Mbit/s down, 750 kbit/s up, 150 ms RTT, CPU 4x slower, cold cache. Numbers come from the sandbox machine with an **empty stub backend** (`scripts/ci-stub-api.mjs`, no product images): they show the weight of the storefront itself, not of a real catalogue. Compare before/after on the same machine; they are not a production figure and not a Lighthouse score.

## Baseline (build of this branch, 6 routes, kilobytes transferred)

| Route | Requests | JS | CSS | Fonts | Total | FCP ms | LCP ms | CLS |
|---|---|---|---|---|---|---|---|---|
| `/` | 32 | 182 | 11 | 207 | 439 | 1372 | 1372 | 0.003 |
| `/shop` | 31 | 187 | 11 | 207 | 442 | 912 | 912 | 0.001 |
| `/categories` | 32 | 182 | 11 | 207 | 439 | 1124 | 1124 | 0.030 |
| `/cart` | 32 | 182 | 11 | 207 | 439 | 860 | 2608 | 0.029 |
| `/checkout` | 36 | 195 | 11 | 207 | 456 | 852 | 852 | 0.001 |
| `/track` | 36 | 190 | 11 | 207 | 452 | 828 | 828 | 0.001 |

## What the numbers say
- **JS is about 180-195 KB gzip per page** and 70 % of it is three shared framework chunks (73 + 45 + 39 KB). The existing budget check (`scripts/check-bundle-budget.mjs`) already guards growth; nothing in the page code stands out.
- **Fonts are 207 KB, about half of every page**, and the single biggest file is the Arabic subset of **Amiri (108 KB)**, used only for headlines (`h1`/`h2`, `globals.css`). Tajawal (body) costs about 60 KB, Cinzel (logo) about 20 KB.
- No image bytes appear here because the stub serves no products; product and hero images are the next thing to measure on the real catalogue (use the same script against staging).
- Layout shift is already low (CLS <= 0.03). `/cart` LCP of 2.6 s is the empty-cart message appearing after hydration: worth a look when real data exists.

## Measured option (NOT applied: it changes the brand typography)
Dropping Amiri (headlines fall back to Tajawal bold) removed 108 KB on `/shop` (442 -> 308 KB, fonts 207 -> 79 KB). Pages where a headline renders still fetched it in that experiment, so the saving needs the `font-display` class and `globals.css` rule removed too. **Owner decision:** keep the calligraphic headlines (cost: 108 KB on first visit, then cached) or switch headlines to Tajawal. Intermediate option for a developer: subset Amiri to the Arabic letters actually used in headlines with `pyftsubset` and self-host it (needs a font file in the repo and a licence check).

## Leftovers (F4, 17 Dec 2026)

- Owner decision: keep the Amiri font; the 108 KB saving above is NOT taken.
- Still open, needs the real staging server with the real catalogue: measure product and hero images (bytes, LCP) with `scripts/measure-mobile.mjs` against staging. Nothing else in the T12 list is left that can be done without it.
- The bundle budget (`scripts/check-bundle-budget.mjs`) stays green and runs inside `npm run verify:all`.
