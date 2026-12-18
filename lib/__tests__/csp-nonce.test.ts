import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  buildCsp,
  cspHeader,
  cspNonceMode,
  newNonce,
  nonceCspHeader,
  staticParamsUnlessNonce,
  strictCspReportOnlyHeader,
} from "../csp";

const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";
const NONCE = "dGVzdC1ub25jZS12YWx1ZQ==";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("CSP nonce flag (off by default)", () => {
  it("is off unless CSP_NONCE is exactly true or report", () => {
    for (const v of [undefined, "", "false", "0", "yes", "1", "ON"]) expect(cspNonceMode(v)).toBe("off");
    expect(cspNonceMode("true")).toBe("on");
    expect(cspNonceMode("TRUE")).toBe("on");
    expect(cspNonceMode(" report ")).toBe("report");
  });

  it("flag off: the enforced policy is unchanged and keeps 'unsafe-inline' for scripts", () => {
    const csp = buildCsp({ apiUrl: "https://api.example.com", https: true });
    expect(directive(csp, "script-src")).toBe("script-src 'self' 'unsafe-inline' https://connect.facebook.net");
    expect(cspHeader({ NEXT_PUBLIC_API_URL: "https://api.example.com" }).key).toBe("Content-Security-Policy");
    expect(nonceCspHeader("off", NONCE, {})).toBeNull();
  });

  it("flag on: scripts need the nonce; no 'unsafe-inline', no wildcard, no eval in production", () => {
    const h = nonceCspHeader("on", NONCE, {
      NEXT_PUBLIC_API_URL: "https://api.example.com/api/v1",
      NEXT_PUBLIC_SITE_URL: "https://shop.example.com",
      NODE_ENV: "production",
    })!;
    expect(h.key).toBe("Content-Security-Policy");
    expect(directive(h.value, "script-src")).toBe(
      `script-src 'self' 'nonce-${NONCE}' 'strict-dynamic' https://connect.facebook.net`,
    );
    expect(directive(h.value, "script-src")).not.toContain("unsafe-inline");
    expect(h.value).not.toContain("unsafe-eval");
    // everything else is the same policy as before
    const base = buildCsp({ apiUrl: "https://api.example.com/api/v1", https: true });
    const rest = (v: string) => v.split("; ").filter((d) => !d.startsWith("script-src"));
    expect(rest(h.value)).toEqual(rest(base));
  });

  it("report mode sends the nonce policy as Report-Only (blocks nothing)", () => {
    expect(nonceCspHeader("report", NONCE, {})!.key).toBe("Content-Security-Policy-Report-Only");
  });

  it("eval is allowed only in development", () => {
    const dev = nonceCspHeader("on", NONCE, { NODE_ENV: "development" })!;
    expect(directive(dev.value, "script-src")).toContain("'unsafe-eval'");
  });

  it("a malformed nonce cannot reach the header", () => {
    for (const bad of [
      "",
      "short",
      "a b c d e f g h i j k l",
      "abc';script-src *;x=1234567890",
      "x\r\nSet-Cookie: a=b0123456789",
    ]) {
      expect(() => buildCsp({ https: true, nonce: bad })).toThrow();
    }
  });

  it("each request gets a fresh, valid nonce", () => {
    const a = newNonce();
    const b = newNonce();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(() => buildCsp({ https: true, nonce: a })).not.toThrow();
  });

  it("the strict report-only option is untouched", () => {
    const h = strictCspReportOnlyHeader({ CSP_STRICT_REPORT: "true" });
    expect(directive(h!.value, "script-src")).toBe("script-src 'self' https://connect.facebook.net");
  });

  it("pages that are cached on demand declare no static params while a nonce mode is on", async () => {
    expect(typeof staticParamsUnlessNonce).toBe("function"); // flag off in this run
    vi.stubEnv("CSP_NONCE", "true");
    vi.resetModules();
    const on = await import("../csp");
    expect(on.staticParamsUnlessNonce).toBeUndefined();
  });
});

describe("next.config headers", () => {
  it("flag off: the static Content-Security-Policy is sent", async () => {
    vi.stubEnv("CSP_NONCE", "");
    vi.resetModules();
    const cfg = (await import("../../next.config")).default;
    const keys = (await cfg.headers!())[0].headers.map((h) => h.key);
    expect(keys).toContain("Content-Security-Policy");
  });

  it("flag on: the static policy is dropped (the proxy sends the nonce policy per request); report mode keeps it", async () => {
    vi.stubEnv("CSP_NONCE", "true");
    vi.resetModules();
    const on = (await import("../../next.config")).default;
    expect((await on.headers!())[0].headers.map((h) => h.key)).not.toContain("Content-Security-Policy");

    vi.stubEnv("CSP_NONCE", "report");
    vi.resetModules();
    const rep = (await import("../../next.config")).default;
    expect((await rep.headers!())[0].headers.map((h) => h.key)).toContain("Content-Security-Policy");
  });
});

describe("proxy.ts", () => {
  const req = () => new NextRequest("https://shop.example.com/shop");

  it("flag off: passes the request through and sets no policy", async () => {
    vi.stubEnv("CSP_NONCE", "");
    const { proxy } = await import("../../proxy");
    const res = proxy(req());
    expect(res.headers.get("content-security-policy")).toBeNull();
    expect(res.headers.get("content-security-policy-report-only")).toBeNull();
    expect(res.headers.get("x-middleware-override-headers")).toBeNull();
  });

  it("flag on: a fresh nonce per request, in the response header and handed to the renderer", async () => {
    vi.stubEnv("CSP_NONCE", "true");
    const { proxy } = await import("../../proxy");
    const a = proxy(req());
    const b = proxy(req());
    const nonceOf = (r: Response) => /'nonce-([^']+)'/.exec(r.headers.get("content-security-policy")!)![1];
    expect(nonceOf(a)).not.toBe(nonceOf(b));
    // the renderer reads the same nonce from the (overridden) request headers
    expect(a.headers.get("x-middleware-override-headers")).toContain("x-nonce");
    expect(a.headers.get("x-middleware-request-x-nonce")).toBe(nonceOf(a));
    expect(a.headers.get("x-middleware-request-content-security-policy")).toBe(
      a.headers.get("content-security-policy"),
    );
  });

  it("report mode: Report-Only header, the enforced one is left to next.config", async () => {
    vi.stubEnv("CSP_NONCE", "report");
    const { proxy } = await import("../../proxy");
    const res = proxy(req());
    expect(res.headers.get("content-security-policy-report-only")).toContain("'nonce-");
    expect(res.headers.get("content-security-policy")).toBeNull();
  });

  it("does not run for build assets, images, the API gateway or link prefetches", async () => {
    const { config } = await import("../../proxy");
    const rule = config.matcher[0] as { source: string; missing: Array<{ key: string }> };
    const re = new RegExp(`^${rule.source}$`);
    expect(re.test("/shop")).toBe(true);
    expect(re.test("/product/a-b")).toBe(true);
    for (const p of ["/_next/static/chunks/a.js", "/_next/image", "/api/guest/orders", "/favicon.ico"]) {
      expect(re.test(p), p).toBe(false);
    }
    expect(rule.missing.map((m) => m.key)).toEqual(["next-router-prefetch", "purpose"]);
  });
});

describe("pixel and inline scripts", () => {
  it("the pixel snippet gets the request's nonce and the layout only reads the request when a nonce mode is on", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("components/meta-pixel.tsx", "utf8")).toMatch(/<Script id="meta-pixel"[^>]*nonce=\{nonce\}/);
    const layout = readFileSync("app/layout.tsx", "utf8");
    expect(layout).toMatch(/cspNonceMode\(process\.env\.CSP_NONCE\) === "off" \? undefined/);
    expect(layout).toContain("<MetaPixel pixelId={publicSettings?.metaPixelId} nonce={nonce} />");
  });
});
