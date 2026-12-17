# Guest-checkout journey on the local docker stack

`tests-e2e-local/journey.spec.ts` drives the REAL backend, database, store, admin and Caddy started by the backend repo's `deploy/local-stack.sh up` (see its runbook `RUNBOOK_LOCAL_STACK`). Nothing real is contacted; cash on delivery only; the card gate stays closed.

```bash
bash deploy/local-stack.sh up                       # in the backend repo
E2E_LOCAL_STACK=1 RIVE_STACK_ROOT=$HOME/stack npm run e2e:local
```
Needs `rive.test`, `api.rive.test`, `admin.rive.test` in `/etc/hosts` and, behind a proxy, `no_proxy='*'` for the browser. The config refuses any domain that does not end in `.test`.

What the 9 tests prove: browse, Arabic search (plain word, with diacritics, other spellings), product page, cart, payment step (cash on delivery selected, no card option on the page), guest order placed, order lookup by number + phone, the order visible in the admin dashboard (browser), staff status changes and the customer seeing the new status, return request through receive / inspect / approve, the refund recorded with its audit entry, customer registration refused (`REGISTRATION_CLOSED`, 403) with no sign-up or account page in the store, and the API refusing the card method while the gate is closed.

Notes: the login route allows 5 attempts per 15 minutes per address (a run uses 2): `docker restart rive-backend-1` between runs. The store caches catalogue reads for 60 seconds, so a brand-new product can take up to a minute to show in the shop. A card refund goes to Paymob and is only covered by mocked unit tests (UNCONFIRMED against the real provider); for cash on delivery the refund is recorded in the system and the money is returned by hand.
