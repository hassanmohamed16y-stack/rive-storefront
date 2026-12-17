# Handover (store repo, short copy)

The full handover (architecture, deployment, backup/restore, incident playbook, PR table, backlog) is in the backend repo's handover document (rive-api, file `HANDOVER` in its docs folder). This file only lists what is specific to this repository.

- Repos (base `main`; every change is reviewed and merged by the owner): `rive-api`, `rive-dashboard`, `rive-storefront`.
- Run the checks: `npm ci && npm run check`. Everything with a PASS/FAIL summary: `npm run verify:all` (`-- --keep-going` lists all failures).
- Whole stack in Docker from zero: the local-stack runbook in the backend repo (`RUNBOOK_LOCAL_STACK`) (`deploy/local-stack.sh up | fixture | smoke | down`).
- Shared contracts are byte-identical copies of the backend's `contracts/`; tests fail when a copy and its manifest disagree.
- Card payments stay closed; nothing here contacts a real provider.

## Store-specific
- E2E: `npm run e2e:mock` (mock backend, no server needed; see `docs/MOCK_E2E.md`), `npm run e2e:readonly` (read only) and `npm run e2e:orders` (NOT re-runnable on one database: the backend refuses a second unconfirmed order from the same phone).
- Guest checkout needs `GUEST_SESSION_SECRET` in production (503 without it); the backend's `setup.sh` / `update.sh` generate it.
- Known gap: no customer sign-in or account page (guest-only at launch), so no "download my data" button; the API `GET /me/data-export` exists.

## Empty-install policy pages (E3)

- `/pages/faq`, `/pages/return-policy`, `/pages/size-guide` and `/pages/discreet-packaging` show a designed "coming soon" page (not a 404, not indexed) until the owner writes them in the dashboard (slugs of the same names). No policy text is written by the code. `terms` and `about-us` still answer 404 when missing.
- The footer links (return policy, FAQ) and the two links on the product page show **only when the page exists and is published**. The size-guide link, the cart return-policy link and the packaging line already behaved this way.
- Checked once per 5 minutes (same revalidate as the pages). If the API is down the links stay hidden.
- Rollback: revert; no data or API change.

## Visit counter (D3) - depends on backend PR "privacy-safe visit counter"
`components/visit-counter.tsx` sends ONE anonymous page view (page type word, referrer word, random view id) to `POST /api/v1/visits` only when (a) the server env `VISIT_COUNTER_ENABLED=true` (default false, read at request time in `app/layout.tsx`) and (b) the visitor pressed agree in the consent banner (`lib/consent.ts`). The banner is shown for the counter alone (own wording, `COPY.consent.textStats`) and withdrawing consent stops counting at once. Nothing else is sent: no path, query string, cookie or user id. Tests: `components/__tests__/visit-counter.test.tsx`. Keep the flag false until the owner's lawyer has read `PRIVACY_AND_RETENTION.md` section 7 (it lives in the docs folder of the backend repo, not here).
