import { describe, expect, it } from "vitest";
import { isProductionHost, normalizeHost, resolveE2eEnv } from "../env.mjs";

const STAGING = {
  STORE_URL: "https://staging.riveeg.com",
  API_URL: "https://api-staging.riveeg.com/",
  ADMIN_URL: "https://admin-staging.riveeg.com/",
  E2E_ADMIN_EMAIL: "e2e@example.test",
  E2E_ADMIN_PASSWORD: "p4ssw0rd-never-printed",
  E2E_TARGET_ENV: "staging",
};

describe("E2E environment: required values", () => {
  it("accepts a complete staging environment and normalises the URLs", () => {
    const result = resolveE2eEnv(STAGING, { requireAdmin: true });
    expect(result.errors).toEqual([]);
    expect(result.config.apiUrl).toBe("https://api-staging.riveeg.com");
    expect(result.config.adminUrl).toBe("https://admin-staging.riveeg.com");
    expect(result.config.hasAdminLogin).toBe(true);
    expect(result.config.hosts).toEqual(["staging.riveeg.com", "api-staging.riveeg.com", "admin-staging.riveeg.com"]);
  });

  it("a missing API_URL is an error and never falls back to localhost", () => {
    const result = resolveE2eEnv({ ...STAGING, API_URL: undefined });
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("API_URL is required but empty or not set");
    expect(result.config.apiUrl).toBe("");
    expect(JSON.stringify(result)).not.toMatch(/localhost|127\.0\.0\.1/);
  });

  it("an empty STORE_URL (a secret that arrived empty) is an error, not an invalid base URL later", () => {
    expect(resolveE2eEnv({ ...STAGING, STORE_URL: "" }).errors).toContain("STORE_URL is required but empty or not set");
  });

  it("rejects values that are not http(s) URLs, without echoing them", () => {
    const result = resolveE2eEnv({ ...STAGING, STORE_URL: "not a url", API_URL: "ftp://x.test" });
    expect(result.errors).toEqual([
      "STORE_URL is not a valid absolute URL",
      "API_URL must start with http:// or https://",
    ]);
  });

  it("with --admin, ADMIN_URL and both credentials are required", () => {
    const result = resolveE2eEnv(
      { STORE_URL: STAGING.STORE_URL, API_URL: STAGING.API_URL, E2E_TARGET_ENV: "staging" },
      { requireAdmin: true },
    );
    expect(result.errors).toEqual([
      "ADMIN_URL is required but empty or not set",
      "E2E_ADMIN_EMAIL is required but empty or not set",
      "E2E_ADMIN_PASSWORD is required but empty or not set",
    ]);
  });

  it("without --admin the admin values are optional, but the admin login is then reported as unavailable", () => {
    const result = resolveE2eEnv({ STORE_URL: STAGING.STORE_URL, API_URL: STAGING.API_URL, E2E_TARGET_ENV: "staging" });
    expect(result.ok).toBe(true);
    expect(result.config.hasAdminLogin).toBe(false);
  });

  it("never puts a secret value into an error message", () => {
    const result = resolveE2eEnv(
      { ...STAGING, E2E_TARGET_ENV: "p4ssw0rd-never-printed", STORE_URL: "p4ssw0rd-never-printed" },
      { requireAdmin: true },
    );
    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).not.toContain("p4ssw0rd-never-printed");
  });
});

describe("E2E environment: production is refused for every suite", () => {
  it("needs E2E_TARGET_ENV declared, for read-only runs too", () => {
    const result = resolveE2eEnv({ ...STAGING, E2E_TARGET_ENV: undefined });
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(["E2E_TARGET_ENV is required (staging, or local for loopback addresses only)"]);
  });

  it("rejects an unknown target name", () => {
    expect(resolveE2eEnv({ ...STAGING, E2E_TARGET_ENV: "production" }).errors).toContain(
      "E2E_TARGET_ENV must be one of: staging, local",
    );
  });

  it.each([
    "https://riveeg.com",
    "https://www.riveeg.com",
    "https://api.riveeg.com",
    "https://admin.riveeg.com",
    "https://RIVEEG.COM",
    "https://riveeg.com.", // fully qualified name with a trailing dot
    "https://riveeg.com:443",
    "https://www.riveeg.com/shop?next=https://staging.riveeg.com",
  ])("refuses the production URL %s even with E2E_TARGET_ENV=staging", (url) => {
    for (const name of ["STORE_URL", "API_URL", "ADMIN_URL"] as const) {
      const result = resolveE2eEnv({ ...STAGING, [name]: url }, { requireAdmin: true });
      expect(result.ok).toBe(false);
      expect(result.errors).toContain(`${name} points at a production host: E2E never runs against production`);
    }
  });

  it("refuses a user-info trick (staging.riveeg.com@riveeg.com)", () => {
    const result = resolveE2eEnv({ ...STAGING, STORE_URL: "https://staging.riveeg.com@riveeg.com" });
    expect(result.errors).toContain("STORE_URL must not contain a user name or password");
    expect(result.ok).toBe(false);
  });

  it("does not treat a look-alike suffix or a staging word elsewhere as staging", () => {
    expect(isProductionHost("staging.riveeg.com.evil.test")).toBe(false); // not ours at all
    expect(isProductionHost("riveeg.com.evil.test")).toBe(false);
    expect(isProductionHost("www.riveeg.com")).toBe(true);
    expect(isProductionHost("stagingriveeg.com")).toBe(false);
    expect(isProductionHost("shop.staging.riveeg.com")).toBe(true); // first label "shop": not marked as staging
    expect(isProductionHost("www-staging.riveeg.com")).toBe(false);
  });

  it("refuses hosts listed in E2E_PRODUCTION_HOSTS, whatever their name or case", () => {
    const result = resolveE2eEnv({
      ...STAGING,
      STORE_URL: "https://shop.other.test",
      API_URL: "https://API.Other.Test.",
      E2E_PRODUCTION_HOSTS: "Shop.Other.Test, api.other.test",
    });
    expect(result.errors).toEqual([
      "STORE_URL points at a production host: E2E never runs against production",
      "API_URL points at a production host: E2E never runs against production",
    ]);
  });

  it("allows a declared staging target on an unrelated host", () => {
    expect(
      resolveE2eEnv({ ...STAGING, STORE_URL: "https://store.example.test", API_URL: "https://api.example.test" }).ok,
    ).toBe(true);
  });

  it("local is for loopback addresses only", () => {
    const loopback = { STORE_URL: "http://127.0.0.1:3100", API_URL: "http://localhost:4599", E2E_TARGET_ENV: "local" };
    expect(resolveE2eEnv(loopback).ok).toBe(true);
    const remote = resolveE2eEnv({ ...loopback, API_URL: "https://api.example.test" });
    expect(remote.errors).toEqual(["API_URL is not a loopback address: E2E_TARGET_ENV=local is for this machine only"]);
  });

  it("classifies hosts", () => {
    expect(isProductionHost("riveeg.com")).toBe(true);
    expect(isProductionHost("API.RIVEEG.COM")).toBe(true);
    expect(isProductionHost("staging.riveeg.com")).toBe(false);
    expect(isProductionHost("api-staging.riveeg.com")).toBe(false);
    expect(isProductionHost("e2e.riveeg.com")).toBe(false);
    expect(isProductionHost("notriveeg.com")).toBe(false);
    expect(normalizeHost("RIVEEG.com.")).toBe("riveeg.com");
  });
});
