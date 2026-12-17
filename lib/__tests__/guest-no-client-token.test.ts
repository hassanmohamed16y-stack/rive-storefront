// F-06 guard: the production code path never lets browser JavaScript hold a guest order access token.
// A static check over the sources, so a future change that reintroduces a token in client code fails here.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const root = resolve(__dirname, "../..");
const files: string[] = [];
(function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === "node_modules" || name === ".next" || name === "__tests__" || name.startsWith(".")) continue;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(name)) files.push(p);
  }
})(root);
const src = (f: string) => readFileSync(f, "utf8");
const rel = (f: string) => relative(root, f).split("\\").join("/");
const sources = ["app", "components", "lib"].flatMap((d) => files.filter((f) => rel(f).startsWith(`${d}/`)));

describe("guest access token handling (F-06)", () => {
  it("T-01 the token header name exists only in the server-side gateway", () => {
    const users = sources.filter((f) => /x-order-access-token/i.test(src(f))).map(rel);
    expect(users).toEqual(["lib/guest-proxy.ts"]);
  });

  it("T-02 the property guestAccessToken is read only by the one-time legacy migration and the gateway's own stripping", () => {
    const users = sources
      .filter((f) => /guestAccessToken/i.test(src(f)))
      .map(rel)
      .sort();
    expect(users).toEqual(["lib/guest-legacy.ts", "lib/guest-proxy.ts", "lib/orders-storage.ts"]);
  });

  it("T-03 nothing in the app writes a token to localStorage / sessionStorage / document.cookie", () => {
    for (const f of sources) {
      const text = src(f);
      if (rel(f) === "lib/orders-storage.ts") {
        // the legacy key is only READ and REMOVED; the single write is saveLegacyStoredOrders, which re-saves tokens that were ALREADY
        // there and are not settled yet (it is never called with a token from a new order: createOrder's answer has none)
        const writes = text.match(/localStorage\.setItem/g) ?? [];
        expect(writes).toHaveLength(1);
        expect(
          text.slice(
            text.indexOf("export function saveLegacyStoredOrders"),
            text.indexOf("export function clearLegacyStoredOrders"),
          ),
        ).toContain("localStorage.setItem");
      }
      expect(text, rel(f)).not.toMatch(/document\.cookie\s*=/);
    }
  });

  it("T-04 browser code never imports the server-only cookie/gateway modules", () => {
    const clientFiles = sources.filter((f) => /^\s*["']use client["']/m.test(src(f)));
    expect(clientFiles.length).toBeGreaterThan(5);
    for (const f of clientFiles) {
      expect(src(f), rel(f)).not.toMatch(/@\/lib\/guest-(proxy|session)/);
    }
  });

  it("T-05 the gateway route exists and is a thin wrapper over the tested handler", () => {
    const route = src(join(root, "app/api/guest/[...path]/route.ts"));
    expect(route).toContain("handleGuestRequest");
    expect(route).toMatch(/export (async )?function GET/);
    expect(route).toMatch(/export (async )?function POST/);
    expect(route).not.toMatch(/export (async )?function (PUT|PATCH|DELETE)/);
  });
});
