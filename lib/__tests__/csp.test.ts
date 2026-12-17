import { describe, expect, it } from "vitest";
import { apiOriginOf, buildCsp, cspHeader, strictCspReportOnlyHeader } from "../csp";

const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

describe("storefront CSP (STORE-SEC-01)", () => {
  const csp = buildCsp({
    apiUrl: "https://api.example.com/api/v1",
    https: true,
  });

  it("allows scripts only from this site and Meta's loader, never from anywhere else", () => {
    expect(directive(csp, "script-src")).toBe("script-src 'self' 'unsafe-inline' https://connect.facebook.net");
    expect(csp).not.toMatch(/script-src[^;]*\*/);
    expect(csp).not.toContain("'unsafe-eval'");
  });

  it("limits fetch/XHR/WebSocket to this site, the API origin and Meta", () => {
    expect(directive(csp, "connect-src")).toBe(
      "connect-src 'self' https://api.example.com https://www.facebook.com https://connect.facebook.net",
    );
  });

  it("closes plugins, <base>, form posts to other sites, frames and framing", () => {
    for (const d of [
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-src 'none'",
      "frame-ancestors 'self'",
    ])
      expect(csp).toContain(d);
  });

  it("images come from this site, Cloudinary, Meta's beacon, data: and blob: only", () => {
    expect(directive(csp, "img-src")).toBe(
      "img-src 'self' data: blob: https://res.cloudinary.com https://www.facebook.com",
    );
  });

  it("upgrade-insecure-requests only when the site is https (a local http build must keep working)", () => {
    expect(csp).toContain("upgrade-insecure-requests");
    expect(buildCsp({ apiUrl: "http://localhost:3000", https: false })).not.toContain("upgrade-insecure-requests");
  });

  it("a same-origin or invalid API address adds no extra origin", () => {
    for (const apiUrl of [undefined, "", "/api", "not a url", "ftp://x.example"]) {
      expect(directive(buildCsp({ apiUrl, https: true }), "connect-src")).toBe(
        "connect-src 'self' https://www.facebook.com https://connect.facebook.net",
      );
    }
    expect(apiOriginOf("https://api.example.com:8443/x?y=1")).toBe("https://api.example.com:8443");
  });

  it("CSP_REPORT_ONLY=true switches the header name so the owner can watch before enforcing", () => {
    expect(
      cspHeader({
        NEXT_PUBLIC_API_URL: "https://a.example",
        NEXT_PUBLIC_SITE_URL: "https://s.example",
      }).key,
    ).toBe("Content-Security-Policy");
    expect(
      cspHeader({
        CSP_REPORT_ONLY: "true",
        NEXT_PUBLIC_API_URL: "https://a.example",
      }).key,
    ).toBe("Content-Security-Policy-Report-Only");
  });

  describe("RIV-REV-014 strict report-only policy (opt-in measurement of a nonce migration)", () => {
    it("is off unless CSP_STRICT_REPORT=true, so nothing changes by default", () => {
      expect(strictCspReportOnlyHeader({ NEXT_PUBLIC_API_URL: "https://a.example" })).toBeNull();
    });
    it("when on, it is REPORT-ONLY (blocks nothing) and has no 'unsafe-inline' in script-src", () => {
      const h = strictCspReportOnlyHeader({
        CSP_STRICT_REPORT: "true",
        NEXT_PUBLIC_API_URL: "https://a.example",
        NEXT_PUBLIC_SITE_URL: "https://s.example",
      });
      expect(h?.key).toBe("Content-Security-Policy-Report-Only");
      expect(directive(h!.value, "script-src")).toBe("script-src 'self' https://connect.facebook.net");
      expect(h!.value).not.toContain("unsafe-eval");
    });
    it("the ENFORCED policy is unchanged by the strict option being available", () => {
      expect(directive(csp, "script-src")).toBe("script-src 'self' 'unsafe-inline' https://connect.facebook.net");
    });
  });
});
