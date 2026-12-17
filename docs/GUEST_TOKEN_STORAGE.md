# Guest order tokens: where they live and why (S8)

**Status: SUPERSEDED (F-06). The tokens no longer live in `localStorage`: see `docs/GUEST_ACCESS.md` (HttpOnly cookie handled by the storefront's own server). The text below is kept as the history of why the earlier build kept them there.**

## What is stored
After a guest places an order the backend answers with `guestAccessToken`. The storefront keeps
`[{ orderNumber, guestAccessToken }]` in `localStorage` under `rive-orders-v1` (`lib/orders-storage.ts`) so the
same device can open "my order", cancel a pending order and retry a card payment without asking for the phone again.

## The risk
`localStorage` can be read by any script that runs on the page. If the storefront ever had an XSS hole, the tokens
of the orders placed on that device could be read. A token opens that one order (view, cancel while pending,
retry payment, upload a transfer receipt); it is not an account credential.

## Why it was not moved to an HttpOnly cookie (at that time)
The backend does not support a cookie, and the storefront called the backend straight from the browser, so it could not add a header from a cookie it cannot read. F-06 solved this without any backend change: the browser now calls the storefront's own `/api/guest/*` routes, whose server reads the cookie and adds the header.
The backend does not support it. Checked in the backend code (`rive-backend`): there is no `Set-Cookie`, no cookie
parser and no cookie-based session anywhere; the order routes read the token **only** from the request header
`X-Order-Access-Token` (`src/orders/orders.controller.ts`). A cookie the browser cannot read could not be turned into
that header by the storefront, so switching storage would break guest order tracking. Nothing was switched.

## What is done now
- Tokens are never put in a URL, never logged and never sent to analytics; error messages never contain them
  (the new customer messages in `lib/messages.ts` are fixed texts).
- The idempotency record in `sessionStorage` holds only a random key and a SHA-256 of the order, not the customer's details.
- The page sets no third-party script on checkout pages (the Meta Pixel is loaded only when a pixel id is configured).

## Recommended architecture change (needs backend work, so a separate decision)
1. The backend issues the guest token as a `Secure; HttpOnly; SameSite=Lax` cookie scoped to the API host and accepts it
   next to the header (CORS already allows credentials).
2. The storefront then keeps only order numbers in `localStorage`.
3. Add an expiry to guest tokens and a "forget this device" action that calls a logout route.
Until then the token stays in `localStorage`, and keeping the storefront free of XSS is the control that matters.
