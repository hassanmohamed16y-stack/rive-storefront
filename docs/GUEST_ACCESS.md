# Guest order access (F-06)

A guest places an order without an account. The backend answers with an **access token** (`guestAccessToken`, 64 hex characters); every later
action on that order (view, cancel, retry payment, upload a transfer screenshot) must present it in the `X-Order-Access-Token` header.

## What changed

Before: the browser stored the token in `localStorage` (`rive-orders-v1`) and sent the header itself, so any script on the page (an XSS, a
compromised third-party tag) could read every token.

Now: **browser JavaScript never holds a token.**

```
browser ──(same origin, cookie)──► /api/guest/...  (storefront server, lib/guest-proxy.ts)
                                      │  reads the token from the HttpOnly cookie,
                                      │  adds X-Order-Access-Token,
                                      ▼
                                   backend /api/v1/...   (unchanged; still validates every token)
```

* Cookie: `__Host-rive_guest` (production) / `rive_guest` (local http) — `HttpOnly; Secure (production); SameSite=Strict; Path=/; Max-Age=30 days`. Content: the access entries of the last 10 orders (`order number`, `order id`, `token`).
* The token is **not** in any response body, URL, log line or analytics event. `createOrder` returns `hasGuestAccess: true` instead.
* CSRF: every POST must come from this site's `Origin` and carry `X-Requested-With: rive-store` (a cross-site page cannot send it without a pre-flight this server never answers); the cookie is also `SameSite=Strict`. The backend still checks the token on every call.
* Routes (anything else is 404): `GET /api/guest/access`, `POST /api/guest/orders`, `GET /api/guest/orders/:n`, `POST /api/guest/orders/:n/cancel`, `POST /api/guest/orders/:n/payment-proof`, `POST /api/guest/payments/create-checkout-session`, `POST /api/guest/session/import`.
* Existing sessions: on the first page load after the release, `GuestSessionMigrator` sends the tokens an older build left in `localStorage` to `/api/guest/session/import`. The server keeps **only the tokens the backend accepts** for that order, writes the cookie, and the browser removes the old key. If that request fails the key stays and the next load retries. There is no silent localStorage fallback: the current build cannot write a token to browser storage (`lib/__tests__/guest-no-client-token.test.ts` fails if it ever does).
* Returning from Paymob (a cross-site navigation) works: the page loads, then its own same-origin requests carry the `SameSite=Strict` cookie.

## Requirements to deploy (not done here; they need the owner)

1. The storefront must be served over **HTTPS** in production (the `__Host-` prefix requires `Secure`) and from one host: the cookie has no `Domain`.
2. The storefront **server** must reach the backend: it uses `API_INTERNAL_URL` (Docker network) or `NEXT_PUBLIC_API_URL`, exactly like page rendering already does. Make sure the reverse proxy forwards `/api/guest/*` to the storefront (Next), **not** to the backend. (The backend's own routes are under `/api/v1/*`.)
3. `NEXT_PUBLIC_SITE_URL` must be the public storefront origin (it is also accepted as a trusted `Origin`).
4. Rate limits: the backend skips throttling for internal callers without a forwarded address (`THROTTLE_SKIP_INTERNAL=true`). The gateway therefore passes the visitor's IP (last `X-Forwarded-For` entry written by the reverse proxy) as the only forwarded address, so each visitor is still limited separately; this assumes the storefront server calls the backend directly (`API_INTERNAL_URL`) with `TRUST_PROXY_HOPS=1`. If it calls through the public proxy instead, every visitor would share the storefront server's address: verify in staging that two different visitors are not throttled together.
5. No backend, CORS or database change is needed. The backend CORS list does not have to allow credentials for this flow.
6. A customer on a **different browser or device** than the one that placed the order has no access (as before); they use order number + phone on `/track`.

## Residual risks

* Tokens are readable by the storefront server and by the user (HttpOnly hides them from page scripts, not from the browser owner).
* Until a browser has run the migration once, its old tokens in `localStorage` remain readable by scripts; the window closes at that browser's first visit after the release. The migration itself briefly handles them in JS.
* `/api/guest/session/import` verifies each token with the backend (at most `MAX_GUEST_ORDERS` per request), so it could be used to test guessed tokens; the backend's per-visitor throttling applies to those calls (see requirement 4), and the proxy (Caddy) should also rate-limit `/api/guest/*`. A token is 256 random bits, so guessing is not feasible.
* A real-browser check of the cookie flags (Chrome, Safari, mobile Safari) has not been done here: it needs a deployed HTTPS environment.


## Campaign 2 changes (N-3, N-4, N-8, expiry, strict contract)

* **Migration of old tokens is per token.** `/api/guest/session/import` answers a verdict for each entry (`imported`, `rejected`, `dropped`, `deferred`) and never a token. The browser removes a token from localStorage only for a SETTLED verdict (`imported`, `rejected` = the backend said 400/401/403/404, `dropped` = beyond the 10 the cookie can hold). A 429, 5xx, timeout, unreachable backend or unreadable answer is `deferred`: the token stays and the next visit retries. The import is idempotent.
* **Forget access.** `POST /api/guest/session/clear` (same CSRF rules; body `{ orderNumber? }`, no token) removes one order or all from the cookie, or deletes the cookie with the same name/Path/flags. The order page has a button for it.
* **Visitor IP, fail closed.** The IP sent to the backend is the entry `GUEST_TRUST_PROXY_HOPS` (default 1) places from the right of `X-Forwarded-For`; IPv4-mapped IPv6 is normalised, a port is stripped, anything else is invalid. A missing / malformed / too-short chain: **in production the request is refused** (`400 GUEST_CLIENT_ADDRESS_REQUIRED`), because behind the proxy that never happens to a real visitor and a shared bucket could be exhausted by one abuser for everyone; outside production (local development without a proxy) the shared address `192.0.2.255` is used and is still rate limited. **Set `GUEST_TRUST_PROXY_HOPS=2` behind Cloudflare + Caddy**, and only if Caddy is configured to trust Cloudflare (`trusted_proxies`); otherwise every visitor shares Cloudflare's addresses. The default Caddyfile in this repository trusts no upstream proxy and overwrites `X-Forwarded-*` from the client; that behaviour is Caddy's documented default and was **not verified on the server**.
* **Request bodies** are limited while they stream (no reliance on `Content-Length`).
* **`Sec-Fetch-Site`**: a request the browser itself declares cross-site is refused.
* **Token expiry** is enforced by the backend (90 days for new guest orders; see `rive-backend/docs/GUEST_TOKEN_EXPIRY.md`). An expired token gets the backend's refusal; the customer uses "track by phone".
* **Contract with the backend** (`contracts/`): the file, `contracts/MANIFEST.json` (version + sha256) and the Backend's copy must agree. The test FAILS when no Backend checkout is found unless `ALLOW_MISSING_BACKEND_CONTRACT=1`. CI sets that variable explicitly because this repository's CI has no Backend checkout; run `RIVE_BACKEND_DIR=<backend> npm run verify:contracts` in the integration run.


## Final campaign: rate limits and CI

**Gateway rate limits** (`lib/guest-rate-limit.ts`, per trusted visitor address, in the storefront process, before any cookie/body/backend work; answer `429 GUEST_RATE_LIMITED` + `Retry-After`, identical whatever the order is):

| Kind | Routes | Limit |
|---|---|---|
| import | `POST session/import` | 5 per 10 minutes |
| create | `POST orders` | 10 per minute |
| mutate | cancel, payment-proof, create-checkout-session, session/clear | 10 per minute |
| read | `GET orders/:n` | 30 per minute |
| probe | `GET access` | 60 per minute |

The backend's own per-visitor throttling still applies behind these. Counters are in memory: exact for one storefront process; with N processes the effective limit is N times higher. Customers behind one carrier NAT share an address (as they already did for the backend's limits).

**Proxy-level limit (optional, owner):** the stock `caddy:2-alpine` image has **no** rate-limit directive. A Caddy-level limit needs a custom image built with a rate-limit plugin (for example `xcaddy build --with github.com/mholt/caddy-ratelimit`), keyed on `{remote_host}`; nothing in this repository assumes it, and no Caddyfile here was changed for it.

**CI contract check:** with the repository secret `RIVE_BACKEND_READ_TOKEN` (fine-grained, read-only "Contents" on rive-api) CI checks out the Backend's `contracts/` and the comparison is strict; without it every run carries a warning annotation and only the local manifest (version + sha256) is enforced.

## Where the visitor's address comes from (verified on a real `next start`, mocked backend)

* Request with **no** `X-Forwarded-For`: Next itself writes one containing the TCP peer (`127.0.0.1` when called locally). The gateway therefore never sees "no header" on a real Next server. In production a loopback address is refused (`400 GUEST_CLIENT_ADDRESS_REQUIRED`): it means nobody in front of the server wrote the visitor's address.
* Request **with** `X-Forwarded-For: a`: Next passes it through unchanged (it does not append its own peer). `X-Forwarded-For: forged, real`: the gateway uses the LAST entry (`GUEST_TRUST_PROXY_HOPS=1`), so what the visitor wrote first is ignored.
* Different visitors (different last entry) get different rate-limit buckets.
* This is only safe if the proxy REPLACES a client-sent `X-Forwarded-For` (Caddy does, unless `trusted_proxies` lists the client) and the Next port is not reachable except through the proxy (compose: only Caddy publishes ports). Both are audited in `rive-backend/docs/archive/PROXY_AUDIT.md` (historical audit; the checklist in it is still the list to confirm) and must be confirmed on the VPS.

## Signed session ids (A2)

With `GUEST_SESSION_SECRET` set (>= 32 characters, server only) the gateway issues the session id as `<43 random>.<HMAC-SHA256>`. A cookie that is forged, edited or signed with another secret is treated as absent (a fresh id is issued) without any backend call. The backend still receives only the 43-character random part, so no backend change is needed. Once the secret is set ONLY signed ids are accepted (no unsigned grace period: the shop launches guest-only with no older ids to keep). Without the secret, unsigned ids work outside production only; in production every guest route answers 503 `GUEST_SECRET_MISSING` until the secret is set. Rotating the secret signs every browser out of its guest order list (orders stay reachable with their tracking page and phone). The `__Host-` cookie prefix already stops planting from sibling subdomains; the signature also covers a planted cookie on the exact host. Tests: `lib/__tests__/guest-session-hmac.test.ts` (HM-1..7).
