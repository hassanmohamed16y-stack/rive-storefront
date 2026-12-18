# Third-party scripts (inventory)

| Script | Loaded when | Why | SRI |
|---|---|---|---|
| `https://connect.facebook.net/en_US/fbevents.js` (Meta Pixel) | only after the visitor agrees AND the dashboard has a Pixel ID | ad measurement | **No.** Meta serves a changing file from that address, so a fixed hash would break the pixel at Meta's next change. SRI cannot be used here; the controls are: consent gate, the CSP allowing only this origin, and the Pixel ID being digits only. |

Nothing else is loaded from outside this site: fonts are self-hosted by Next, there is no tag manager, no analytics script, no chat widget, no CDN stylesheet.
`lib/__tests__/script-inventory.test.ts` fails if a new `<script src>` / `<link href>` to another host appears in the source, or if the CSP `script-src` gains an origin. To add a script, update this table in the same change.

## security.txt

`/.well-known/security.txt` is served only when the owner sets `SECURITY_CONTACT` (mailto: or https:). Unset = 404. The `Expires` field is always 180 days from the request, so it never goes stale.

With the `CSP_NONCE` build flag on (see `docs/CSP_ROLLOUT.md`), the inline pixel snippet carries the per-request nonce and `fbevents.js` is started by it (`'strict-dynamic'`); the list of script origins above does not change.
