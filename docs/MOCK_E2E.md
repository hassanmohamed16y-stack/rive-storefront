# Browser tests against a mock API

`scripts/mock-api.mjs` is a stand-in for the backend that follows the contract files; `playwright.mock.config.ts` starts it together with `next start` and runs `tests-e2e-mock/` on a phone-sized browser. **Nothing here proves behaviour against the real backend** (UNCONFIRMED against the real provider); it checks what the storefront does with answers of the documented shape.

```
node scripts/mock-api.mjs 4610 &            # the build prerenders pages, so the mock must be up
NEXT_PUBLIC_API_URL=http://127.0.0.1:4610 API_INTERNAL_URL=http://127.0.0.1:4610 npx next build
CHROMIUM_PATH=/path/to/chromium npm run e2e:mock
```

- Every mock answer carries `x-mock-api: e2e-only`. State: `POST /__mock/config` (settings, pages), `POST /__mock/reset`, `GET /__mock/state` (orders and coupon checks received).
- Pages the server caches (ISR) cannot be flipped from a browser test; the unit tests cover both states, the browser tests assert consistency.
- `tests-e2e-mock/support/axe.ts` runs axe-core (local file, WCAG 2.x A/AA) on a page.
