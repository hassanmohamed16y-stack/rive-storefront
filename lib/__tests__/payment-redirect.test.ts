import { describe, expect, it } from "vitest";
import { trustedPaymentHosts, trustedPaymentRedirect } from "../payment-redirect";

const GOOD = "https://accept.paymob.com/unifiedcheckout/?publicKey=pk&clientSecret=cs";

describe("trustedPaymentRedirect (S7)", () => {
  it("accepts the hosted checkout address the backend builds, unchanged", () => {
    expect(trustedPaymentRedirect(GOOD)).toBe(GOOD);
    expect(trustedPaymentRedirect(`  ${GOOD}  `)).toBe(GOOD);
    expect(trustedPaymentRedirect("https://ACCEPT.paymob.com/unifiedcheckout/?x=1")).toBe(
      "https://accept.paymob.com/unifiedcheckout/?x=1",
    );
  });

  it.each([
    ["http", "http://accept.paymob.com/unifiedcheckout/?x=1"],
    ["another host", "https://evil.example.com/unifiedcheckout/?x=1"],
    ["a look-alike prefix", "https://accept.paymob.com.evil.example/unifiedcheckout/"],
    ["a look-alike suffix", "https://evilaccept.paymob.com/unifiedcheckout/"],
    ["a sub-domain that was not listed", "https://pay.accept.paymob.com/unifiedcheckout/"],
    ["a trailing-dot host", "https://accept.paymob.com./unifiedcheckout/"],
    ["user info in the address", "https://accept.paymob.com@evil.example/unifiedcheckout/"],
    ["user info before the real host", "https://user:pw@accept.paymob.com/unifiedcheckout/"],
    ["a port", "https://accept.paymob.com:8443/unifiedcheckout/"],
    ["a path outside the checkout", "https://accept.paymob.com/api/auth/tokens"],
    ["a path trick", "https://accept.paymob.com/unifiedcheckoutx/"],
    ["a protocol-relative address", "//accept.paymob.com/unifiedcheckout/"],
    ["a relative path", "/unifiedcheckout/"],
    ["a backslash trick", "https:\\\\accept.paymob.com\\unifiedcheckout\\"],
    ["javascript:", "javascript:alert(1)"],
    ["data:", "data:text/html,<script>alert(1)</script>"],
    ["an empty string", ""],
    ["only spaces", "   "],
    ["a malformed address", "https://"],
    ["a malformed address with spaces", "https://accept paymob.com/unifiedcheckout/"],
  ])("refuses %s", (_label, value) => {
    expect(trustedPaymentRedirect(value)).toBeNull();
  });

  it.each([undefined, null, 42, {}, [], true])("refuses a value that is not a string (%j)", (value) => {
    expect(trustedPaymentRedirect(value)).toBeNull();
  });

  it("another host is trusted only when it is configured explicitly, and only that exact host", () => {
    const hosts = trustedPaymentHosts("pay.example-provider.com, not a host, nodot");
    expect(hosts).toEqual(["accept.paymob.com", "pay.example-provider.com"]);
    expect(trustedPaymentRedirect("https://pay.example-provider.com/unifiedcheckout/?a=1", hosts)).not.toBeNull();
    expect(trustedPaymentRedirect("https://other.example-provider.com/unifiedcheckout/?a=1", hosts)).toBeNull();
    expect(
      trustedPaymentRedirect("https://pay.example-provider.com/unifiedcheckout/", trustedPaymentHosts(undefined)),
    ).toBeNull();
  });

  it("the default list is only the backend's own checkout host", () => {
    expect(trustedPaymentHosts(undefined)).toEqual(["accept.paymob.com"]);
    expect(trustedPaymentHosts("")).toEqual(["accept.paymob.com"]);
  });
});
