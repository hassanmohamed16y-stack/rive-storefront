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

## Cart page check (18 Dec 2026)

Why `/cart` scores lower than the other pages in Lighthouse mobile, and what was tried. Method: production build against `scripts/mock-api.mjs`, Lighthouse 13.9 mobile preset (performance only, headless Chromium), three runs per case, same machine for every figure. The machine is faster than the one that produced the earlier cart score of 70, so compare the rows with each other, not with that number.

| Case | Score | TBT ms | LCP ms | CLS |
|---|---|---|---|---|
| `/cart`, empty cart | 87 / 89 / 89 | 90 - 148 | 3630 - 3850 | 0.029 |
| `/cart`, 3 items saved | 93 / 93 / 93 | 98 - 122 | 760 | 0.149 |
| `/`, `/shop`, `/categories`, `/track`, `/about` | 98 - 100 | 50 - 130 | 650 - 780 | 0.001 - 0.036 |

What the cart route loads and runs:
- **No route-specific JavaScript.** The first-load chunk list of `/cart` is identical to `/about` (169 KB gzip). The cart view is already part of the shared layout chunk (the header's cart drawer imports it), so the cart page adds no bytes of its own.
- **Scripting on the cart page** (CPU profile at 4x slowdown): about 470 ms in total, of which the React runtime is 158 ms, the module loader 133 ms and the app's own layout code 21 ms. Nothing in the cart code stands out.
- **The low LCP on an empty cart is structural.** The saved cart lives in the browser, so the server can only send a placeholder; the empty-cart message is created after hydration and becomes the largest text on the page. Lighthouse's simulated slow-4G figure therefore equals the time to download and run the shared framework chunks. A cart with items does not show this (LCP 760 ms) but moves the footer when the list appears (CLS 0.149).
- **Third-party scripts:** none on this page. The Meta pixel is only loaded after the visitor accepts cookies.

Tried and not kept:
- Loading the drawer's cart view lazily (dynamic import): the first-load JS of the other pages dropped, but the total grew from 255.4 KB to 286.9 KB gzip (the bundler duplicated shared modules into the lazy chunks), so it was reverted.
- Turning off link prefetch for the product links inside the cart: one request fewer, no measurable change in score or TBT, so it was not kept.

Options that would change what shoppers see (owner decision, not applied): reserve more height for the cart placeholder (fixes the footer jump for carts with items, adds a gap for an empty cart), or send the empty-cart message in the server HTML (shows it briefly to shoppers who have items).
