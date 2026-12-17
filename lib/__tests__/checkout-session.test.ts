import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, PAYMENT_REDIRECT_REJECTED, createCheckoutSession } from "../api";

const API_URL = "https://api.example.com";
const fetchMock = vi.fn();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", API_URL);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// This is exactly what PaymobService.createCheckoutSession returns today.
const backendResponse = {
  sessionId: "csk_123",
  url: "https://accept.paymob.com/unifiedcheckout/?publicKey=pk&clientSecret=csk_123",
  orderId: "o1",
  orderNumber: "RIV-1",
  message: "Checkout session created successfully.",
};

describe("createCheckoutSession", () => {
  it("turns the backend's `url` into the redirectUrl the checkout navigates to", async () => {
    fetchMock.mockResolvedValueOnce(json(backendResponse));
    const session = await createCheckoutSession("o1");
    expect(session.redirectUrl).toBe(backendResponse.url);
  });

  it("sends only the order id, to the storefront's own gateway, with no token and no cross-site call (F-06)", async () => {
    fetchMock.mockResolvedValueOnce(json(backendResponse));
    await createCheckoutSession("o1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("/api/guest/payments/create-checkout-session");
    expect(JSON.parse(init.body)).toEqual({ orderId: "o1" });
    const headers = new Headers(init.headers);
    expect(headers.get("X-Order-Access-Token")).toBeNull();
    expect(headers.get("X-Requested-With")).toBe("rive-store");
    expect(init.credentials).toBe("same-origin");
  });

  it("still accepts an older backend that sends redirectUrl", async () => {
    fetchMock.mockResolvedValueOnce(json({ redirectUrl: "https://accept.paymob.com/unifiedcheckout/?clientSecret=x" }));
    expect((await createCheckoutSession("o1")).redirectUrl).toBe(
      "https://accept.paymob.com/unifiedcheckout/?clientSecret=x",
    );
  });

  it.each([
    ["no link at all", { sessionId: "x" }],
    ["an empty link", { url: "" }],
    ["a non-https link", { url: "http://accept.paymob.com/x" }],
    ["a javascript: link", { url: "javascript:alert(1)" }],
    // S7: HTTPS alone is not trusted
    ["another host over https", { url: "https://evil.example.com/unifiedcheckout/?clientSecret=x" }],
    ["a look-alike host", { url: "https://accept.paymob.com.evil.example/unifiedcheckout/" }],
    ["a protocol-relative link", { url: "//accept.paymob.com/unifiedcheckout/" }],
  ])("throws (never navigates) when the backend returns %s", async (_label, body) => {
    fetchMock.mockResolvedValueOnce(json(body));
    await expect(createCheckoutSession("o1")).rejects.toBeInstanceOf(ApiError);
  });

  it("S7: an untrusted link is refused with a code the screens can recognise, and nothing is navigated", async () => {
    fetchMock.mockResolvedValueOnce(json({ url: "https://evil.example.com/unifiedcheckout/" }));
    await expect(createCheckoutSession("o1")).rejects.toMatchObject({ code: PAYMENT_REDIRECT_REJECTED, status: 502 });
  });
});
