# Accessibility check with axe (B1)

`npm run a11y:axe -- http://127.0.0.1:3099 [routes...]` runs axe-core 4 (WCAG 2.0/2.1 A and AA plus best-practice rules) on a phone-sized Chromium and exits 1 on any *serious* or *critical* finding. Set `CHROMIUM_PATH` when Playwright's own browser is not installed.

To get product cards on screen without a real backend: `node scripts/a11y-fixture-api.mjs 4598`, build and start the store with `NEXT_PUBLIC_API_URL=http://127.0.0.1:4598`, then run the command above. The fixture holds 3 invented products and no images.

## Result (this branch)
- First run (empty stub backend, 10 routes): 1 moderate finding, `heading-order` on `/categories` (the h1 was followed by h3 headings when no category exists). Fixed: the three "pillar" headings are h2.
- Second run (fixture backend, `/`, `/shop`, `/categories`, two product pages, `/cart`, `/checkout`, `/search`): **0 violations**.

## What this does NOT prove
axe finds roughly a third of real accessibility problems. Not covered: keyboard-only use of the checkout, a screen-reader pass (VoiceOver/TalkBack) on the Arabic text, focus order after the consent banner, the order-confirmation and order-tracking pages with real data, colour contrast of hover/focus states, images' alt text with real photos, and the admin dashboard (separate repository, needs a login). Those need a person with the device.

## Coverage after F4 (17 Dec 2026)

`npm run a11y:axe` now covers 19 routes by default: home, shop, categories, collections, cart, checkout, track, about, contact, search, offers, under-200, a product page, the privacy page, the four "coming soon" pages (faq, return-policy, size-guide, discreet-packaging) and the 404 page. Result against the fixture API (phone viewport): 0 violations of any impact.

Not covered by axe (needs a real order or a person with a screen reader): the order-confirmation page with a real order, the checkout error states, and keyboard-only / screen-reader walkthroughs. The fixture API answers 404 for static pages, as the real backend does when a page is not written yet.
