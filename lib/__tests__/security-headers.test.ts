import { describe, expect, it } from "vitest";
import nextConfig, { securityHeaders } from "../../next.config";

describe("STORE-SEC-02: the app sends its own security headers", () => {
  it("applies the headers to every route", async () => {
    const rules = await nextConfig.headers!();
    expect(rules).toHaveLength(1);
    expect(rules[0].source).toBe("/:path*");
    expect(rules[0].headers).toEqual(expect.arrayContaining(securityHeaders));
  });

  it("covers nosniff, referrer policy, framing and the permission policy", () => {
    const map = new Map(securityHeaders.map((h) => [h.key, h.value]));
    expect(map.get("X-Content-Type-Options")).toBe("nosniff");
    expect(map.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(map.get("X-Frame-Options")).toBe("SAMEORIGIN");
    const permissions = map.get("Permissions-Policy") ?? "";
    for (const feature of ["camera=()", "microphone=()", "geolocation=()", "payment=()"]) {
      expect(permissions).toContain(feature);
    }
    // The transfer box copies the destination number: that one must stay allowed.
    expect(permissions).toContain("clipboard-write=(self)");
  });

  it("does not advertise the framework", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});
