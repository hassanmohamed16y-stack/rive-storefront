import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { handleGuestRequest } from "../guest-proxy";
import { GuestRateLimiter } from "../guest-rate-limit";

/**
 * Every Backend route the storefront really calls, checked against the route contract the BACKEND publishes
 * (rive-backend contracts/api-routes.contract.json, pinned by its contracts/MANIFEST.json). No contract is kept here: this test runs the
 * storefront's own code (lib/api.ts and the /api/guest gateway) with a fetch stand-in, records what it would send to the backend, and
 * compares it with the Backend's contract:
 *   HTTP method + route path, query keys, request body keys (unknown key = 400 in the backend, required key missing = 400), value types /
 *   enum values where the contract has them, and no body where the contract has none.
 * Authentication: the published contract has no auth field, so this checks what the storefront SENDS (never an Authorization header; the
 * order access token only on the three guest-order routes that read or change a given order) and relies on the Backend's own route audit
 * (src/security/route-protection.spec.ts) for what each route demands.
 * Responses: the contract has no response schema either. The few response fields the storefront relies on are listed in RESPONSE_ASSUMPTIONS
 * and only documented here (PARTIALLY VERIFIED by design), not invented.
 *
 * Strict: a missing Backend contract FAILS unless ALLOW_MISSING_BACKEND_CONTRACT=1 (an explicit RIVE_BACKEND_DIR is the only source when set).
 */
const root = resolve(__dirname, "../..");
const candidates = process.env.RIVE_BACKEND_DIR
  ? [process.env.RIVE_BACKEND_DIR]
  : [
      resolve(root, ".backend"),
      resolve(root, "../rem-backend"),
      resolve(root, "../backend"),
      resolve(root, "../rive-api"),
      resolve(root, "../rive-backend"),
    ];
const backendDir =
  candidates.find(
    (d) => existsSync(join(d, "contracts/api-routes.contract.json")) && existsSync(join(d, "contracts/MANIFEST.json")),
  ) ?? null;
const allowMissing = process.env.ALLOW_MISSING_BACKEND_CONTRACT === "1";

type Field = { optional: boolean; types?: string[]; values?: string[] };
type Entry = {
  body: { fields: Record<string, Field> } | null;
  query: { fields: Record<string, Field> } | null;
  namedQuery: string[];
};
const contract: Record<string, Entry> = backendDir
  ? JSON.parse(readFileSync(join(backendDir, "contracts/api-routes.contract.json"), "utf8"))
  : {};
const manifest = backendDir
  ? (JSON.parse(readFileSync(join(backendDir, "contracts/MANIFEST.json"), "utf8")) as {
      contracts: Record<string, { sha256: string }>;
    })
  : null;

/** Fields of the backend responses that the storefront reads. Documented, not machine-checkable from the published contract. */
export const RESPONSE_ASSUMPTIONS = [
  "POST /orders -> { id, orderNumber, guestAccessToken } (gateway: moves the token into the HttpOnly cookie)",
  "GET /orders/:x, POST /orders/:x/cancel, POST /orders/track -> order details (status, paymentStatus, items, totals)",
  "POST /payments/create-checkout-session -> { url } (older: redirectUrl), only the hosted Paymob address is trusted",
  "POST /orders/:x/payment-proof -> { paymentProofUrl, paymentProofAt }",
  "GET /products -> { data, meta }; the other public lists -> array or { data }",
];

type Captured = {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
  multipart: boolean;
  headers: Headers;
};
const captured: Captured[] = [];
const TOKEN = "a".repeat(64);
const SITE = "http://localhost:3000";
const rateLimiter = new GuestRateLimiter();

const backendFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const url = new URL(String(input));
  const headers = new Headers(init?.headers);
  const ct = headers.get("content-type") ?? "";
  let body: unknown;
  const raw = init?.body;
  if (typeof raw === "string") body = JSON.parse(raw);
  else if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw))
    body = ct.startsWith("multipart/") ? "multipart" : JSON.parse(new TextDecoder().decode(raw as ArrayBuffer));
  else if (raw instanceof FormData) body = "multipart";
  captured.push({
    method: (init?.method ?? "GET").toUpperCase(),
    path: url.pathname.replace(/^\/api\/v1/, "") || "/",
    query: Object.fromEntries(url.searchParams),
    body,
    multipart: body === "multipart",
    headers,
  });
  const p = url.pathname;
  const json = (o: unknown, status = 200) =>
    new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  if (p.endsWith("/guest-sessions/entries")) {
    const sid = headers.get("x-guest-session") ?? "";
    if ((init?.method ?? "GET") === "POST") {
      const b = JSON.parse(String(init?.body)) as { orderNumber: string; token: string };
      sessionStore.set(sid, [
        { orderNumber: b.orderNumber, orderId: "o1", token: b.token },
        ...(sessionStore.get(sid) ?? []).filter((e) => e.orderNumber !== b.orderNumber),
      ]);
      return json({ count: sessionStore.get(sid)!.length });
    }
    return json(sessionStore.get(sid) ?? []);
  }
  if ((init?.method ?? "GET") === "POST" && p.endsWith("/orders"))
    return json({ id: "o1", orderNumber: "RV-1", guestAccessToken: TOKEN, status: "PENDING" }, 201);
  if (p.endsWith("/create-checkout-session"))
    return json({ url: "https://accept.paymob.com/unifiedcheckout/?publicKey=x&clientSecret=y" });
  if (p.endsWith("/payment-proof"))
    return json({ paymentProofUrl: "https://example.test/p.jpg", paymentProofAt: "2026-01-01T00:00:00.000Z" });
  if (p === "/api/v1/products") return json({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
  if (/\/(categories|collections|banners|shipping-zones)$/.test(p)) return json([]);
  return json({ id: "o1", orderNumber: "RV-1", status: "PENDING", items: [], products: [] });
};

const sessionStore = new Map<string, Array<{ orderNumber: string; orderId: string; token: string }>>();
let cookie = "";
const gatewayFetch = async (input: string, init?: RequestInit): Promise<Response> => {
  const headers = new Headers(init?.headers);
  headers.set("origin", SITE);
  headers.set("x-forwarded-for", "203.0.113.50");
  if (cookie) headers.set("cookie", cookie);
  const req = new Request(`${SITE}${input}`, {
    method: init?.method ?? "GET",
    headers,
    body: init?.body as BodyInit | undefined,
    ...(init?.body ? { duplex: "half" } : {}),
  } as RequestInit);
  const res = await handleGuestRequest(req, {
    backendBase: () => "https://api.internal/api/v1",
    fetchImpl: backendFetch as unknown as typeof fetch,
    production: false,
    siteUrl: SITE,
    rateLimiter,
  });
  const set = res.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0]; // the first Set-Cookie is the guest session id (a legacy-cookie removal, if any, comes after it)
  return res;
};

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.com");
  vi.stubEnv("API_INTERNAL_URL", "https://api.example.com");
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) =>
    String(input).startsWith("/api/guest") ? gatewayFetch(String(input), init) : backendFetch(input, init),
  );
  const safe = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch {
      /* only the request matters here */
    }
  };
  // public, read-only
  await safe(
    api.getProducts({
      page: 1,
      limit: 12,
      category: "c",
      collection: "k",
      minPrice: "10",
      maxPrice: "900",
      isFeatured: true,
      search: "silk",
      sortBy: "price",
      sortOrder: "asc",
    }),
  );
  await safe(api.getProduct("silk-dress"));
  await safe(api.getCategories());
  await safe(api.getCollections());
  await safe(api.getCollection("summer"));
  await safe(api.getBanners());
  await safe(api.getSiteSettings());
  await safe(api.getPublicSiteSettings());
  await safe(api.getShippingZones());
  await safe(api.getStaticPage("privacy"));
  // public, with a body
  await safe(api.validateCoupon("WELCOME10", 450));
  await safe(api.trackOrder("RV-1", "01012345678"));
  // guest orders, through the real gateway (the first call sets the HttpOnly cookie that the later ones send)
  await safe(
    api.createOrder({
      customerName: "Mona",
      customerEmail: "m@example.com",
      shippingAddress: "5 Tahrir St",
      shippingCity: "Cairo",
      shippingPhone: "01012345678",
      notes: "n",
      couponCode: "WELCOME10",
      marketingOptIn: true,
      idempotencyKey: "idem-key-0001",
      paymentMethod: "COD",
      items: [{ productVariantId: "v1", quantity: 2 }],
      utmSource: "s",
      utmMedium: "m",
      utmCampaign: "c",
      utmContent: "x",
    }),
  );
  await safe(api.getOrder("RV-1"));
  await safe(api.cancelOrder("RV-1"));
  await safe(api.createCheckoutSession("o1"));
  await safe(api.uploadPaymentProof("RV-1", new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }), "t.jpg"));
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const keyOf = (method: string, path: string): string | undefined => {
  return Object.keys(contract).find((k) => {
    const [m, p] = k.split(" ");
    if (m !== method) return false;
    const re = new RegExp("^" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/:x/g, "[^/]+") + "/?$");
    return re.test(path);
  });
};

describe("the Backend's published route contract is available and is the published one", () => {
  it("R-00 found (strict) and its hash is the one in the Backend's manifest", () => {
    if (!backendDir) {
      expect(
        allowMissing,
        "Backend contract not found: set RIVE_BACKEND_DIR to the Backend checkout (or ALLOW_MISSING_BACKEND_CONTRACT=1 for a local run without it)",
      ).toBe(true);
      return;
    }
    const h = createHash("sha256")
      .update(readFileSync(join(backendDir, "contracts/api-routes.contract.json")))
      .digest("hex");
    expect(manifest?.contracts["api-routes.contract.json"]?.sha256).toBe(h);
  });
});

describe.skipIf(!backendDir)("what the storefront sends, against the Backend's route contract", () => {
  // The routes the storefront is meant to use. A change that stops (or adds) a call must update this list on purpose.
  const EXPECTED = [
    "GET /products",
    "GET /products/:x",
    "GET /categories",
    "GET /collections",
    "GET /collections/:x",
    "GET /banners",
    "GET /settings/site/public",
    "GET /shipping-zones",
    "GET /static-pages/:x",
    "POST /coupons/validate",
    "POST /orders/track",
    "POST /orders",
    "GET /orders/:x",
    "POST /orders/:x/cancel",
    "POST /orders/:x/payment-proof",
    "POST /payments/create-checkout-session",
    "GET /guest-sessions/entries",
    "POST /guest-sessions/entries", // RIV-REV-090: the server-side guest session
  ];

  it("R-01 the exercise reached every route the storefront uses (and nothing else)", () => {
    const keys = [...new Set(captured.map((c) => keyOf(c.method, c.path) ?? `UNKNOWN ${c.method} ${c.path}`))].sort();
    expect(keys).toEqual([...EXPECTED].sort());
  });

  it("R-02 every call is a method + path the Backend publishes", () => {
    for (const c of captured)
      expect(keyOf(c.method, c.path), `${c.method} ${c.path} is not in the Backend contract`).toBeDefined();
  });

  it("R-03 query keys are the contract's, required ones are present", () => {
    for (const c of captured) {
      const e = contract[keyOf(c.method, c.path)!];
      const allowed = new Set([...Object.keys(e.query?.fields ?? {}), ...(e.namedQuery ?? [])]);
      for (const k of Object.keys(c.query))
        expect(allowed.has(k), `${c.method} ${c.path}: query key "${k}" is not accepted by the backend`).toBe(true);
      for (const [k, f] of Object.entries(e.query?.fields ?? {}))
        if (!f.optional) expect(c.query[k], `${c.method} ${c.path}: required query "${k}"`).toBeDefined();
    }
  });

  it("R-04 request bodies: only contract fields, required fields present, types / enum values respected, no body where the contract has none", () => {
    for (const c of captured) {
      const e = contract[keyOf(c.method, c.path)!];
      if (c.multipart) continue; // the screenshot upload: the contract lists no JSON body for it; checked in R-05
      if (!e.body) {
        expect(c.body, `${c.method} ${c.path}: the contract has no body`).toBeUndefined();
        continue;
      }
      const body = c.body as Record<string, unknown>;
      for (const [k, v] of Object.entries(body)) {
        const f = e.body.fields[k];
        expect(f, `${c.method} ${c.path}: body key "${k}" is not accepted by the backend`).toBeDefined();
        if (f.types?.includes("string")) expect(typeof v, `${k}`).toBe("string");
        if (f.types?.includes("number")) expect(typeof v, `${k}`).toBe("number");
        if (f.values) expect(f.values, `${k}`).toContain(v);
      }
      for (const [k, f] of Object.entries(e.body.fields))
        if (!f.optional) expect(body[k], `${c.method} ${c.path}: required body field "${k}"`).toBeDefined();
    }
  });

  it("R-05 the transfer screenshot goes as multipart to the route the contract lists, with the order token", () => {
    const proof = captured.find((c) => c.path.endsWith("/payment-proof"))!;
    expect(proof.method).toBe("POST");
    expect(proof.multipart).toBe(true);
    expect(proof.headers.get("content-type")?.toLowerCase()).toMatch(/^multipart\/form-data/);
    expect(proof.headers.get("x-order-access-token")).toBe(TOKEN);
  });

  it("R-06 authentication as sent: never an Authorization header; the order token only on the guest routes of one order; the gateway forwards the visitor address", () => {
    const ORDER_ROUTES = new Set([
      "GET /orders/:x",
      "POST /orders/:x/cancel",
      "POST /orders/:x/payment-proof",
      "POST /payments/create-checkout-session",
    ]);
    for (const c of captured) {
      const key = keyOf(c.method, c.path)!;
      expect(c.headers.get("authorization"), key).toBeNull();
      if (ORDER_ROUTES.has(key)) expect(c.headers.get("x-order-access-token"), key).toBe(TOKEN);
      else expect(c.headers.get("x-order-access-token"), key).toBeNull();
      if (key === "POST /orders" || ORDER_ROUTES.has(key))
        expect(c.headers.get("x-forwarded-for"), key).toBe("203.0.113.50");
    }
  });

  it("R-07 the browser never sees the token: the gateway answer to order creation carries none, the call to the backend goes without a cookie", () => {
    const create = captured.find((c) => c.method === "POST" && c.path === "/orders")!;
    expect(create.headers.get("cookie")).toBeNull();
    expect(cookie.startsWith("rive_gsid=")).toBe(true); // the browser holds only the opaque session id ...
    expect(cookie).not.toContain(TOKEN); // ... never the token
    const stored = [...sessionStore.values()].flat();
    expect(stored.some((e) => e.token === TOKEN)).toBe(true); // the token lives server-side, under that session
  });

  it("R-07b the session routes carry the opaque session id (not the order token) and the visitor address; the id matches the browser's cookie", () => {
    const sess = captured.filter((c) => c.path.startsWith("/guest-sessions/"));
    expect(sess.length).toBeGreaterThanOrEqual(2);
    for (const c of sess) {
      expect(c.headers.get("x-guest-session")).toBe(cookie.split("=")[1]);
      expect(c.headers.get("x-order-access-token")).toBeNull();
      expect(c.headers.get("authorization")).toBeNull();
      expect(c.headers.get("cookie")).toBeNull();
      expect(c.headers.get("x-forwarded-for")).toBe("203.0.113.50");
    }
  });

  it("R-08 completeness: every backend path literal in lib/api.ts is a route of the contract", () => {
    const src = readFileSync(join(root, "lib/api.ts"), "utf8");
    const paths = new Set<string>();
    for (const m of src.matchAll(/(?:request|clientRequest)<[^>]*>\(\s*[`"'](\/[^`"'?]*)/g))
      paths.add(m[1].replace(/\$\{[^}]+\}/g, ":x"));
    const gatewayLocal = (p: string) => p === "/access" || p.startsWith("/session/");
    const unknown = [...paths].filter(
      (p) =>
        !gatewayLocal(p) &&
        !Object.keys(contract).some((k) => new RegExp("^" + k.split(" ")[1].replace(/:x/g, "[^/]+") + "$").test(p)),
    );
    expect(unknown, "paths in lib/api.ts that the Backend does not publish").toEqual([]);
    expect(paths.size).toBeGreaterThan(8);
  });

  it("R-09 the response fields the storefront relies on are listed (documentation of what the contract cannot prove)", () => {
    expect(RESPONSE_ASSUMPTIONS.length).toBeGreaterThan(3);
    expect(readdirSync(join(backendDir!, "contracts"))).toContain("MANIFEST.json");
  });
});
