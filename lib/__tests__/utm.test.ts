// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildOrderBody } from "../checkout";
import { UTM_MAX_AGE_MS, UTM_STORAGE_KEY, captureUtm, isUtmSendingEnabled, loadUtm, parseUtm } from "../utm";

describe("UTM attribution", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.unstubAllEnvs());

  it("parses only the four campaign tags", () => {
    expect(
      parseUtm("?utm_source=facebook&utm_medium=paid&utm_campaign=winter&utm_content=v1&fbclid=x&email=a@b.c"),
    ).toEqual({
      utmSource: "facebook",
      utmMedium: "paid",
      utmCampaign: "winter",
      utmContent: "v1",
    });
    expect(parseUtm("?q=robe")).toBeNull();
    expect(parseUtm("")).toBeNull();
  });

  it("trims, removes control characters and caps the length", () => {
    const long = "a".repeat(300);
    const utm = parseUtm(`?utm_source=%20fb%0A%20&utm_campaign=${long}`);
    expect(utm?.utmSource).toBe("fb");
    expect(utm?.utmCampaign).toHaveLength(150);
  });

  it("saves on landing (last click wins) and reads back within 30 days", () => {
    captureUtm("?utm_source=instagram", 1000);
    captureUtm("?utm_source=tiktok&utm_campaign=eid", 2000);
    captureUtm("?page=2", 3000); // no tags: keeps the previous ones
    expect(loadUtm(4000)).toEqual({ utmSource: "tiktok", utmCampaign: "eid" });
  });

  it("forgets tags older than 30 days and survives corrupt storage", () => {
    captureUtm("?utm_source=fb", 0);
    expect(loadUtm(UTM_MAX_AGE_MS + 1)).toBeNull();
    expect(window.localStorage.getItem(UTM_STORAGE_KEY)).toBeNull();
    window.localStorage.setItem(UTM_STORAGE_KEY, "{not json");
    expect(loadUtm()).toBeNull();
  });

  it("is sent only when NEXT_PUBLIC_SEND_UTM=true", () => {
    expect(isUtmSendingEnabled()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_SEND_UTM", "true");
    expect(isUtmSendingEnabled()).toBe(true);
  });

  it("adds the tags to the order body, and nothing when absent", () => {
    const values = {
      customerName: "سارة",
      customerEmail: "s@example.com",
      shippingAddress: "شارع 1",
      shippingCity: "القاهرة",
      shippingPhone: "01012345678",
      notes: "",
      couponCode: "",
      paymentMethod: "COD" as const,
    };
    const cart = { items: [] } as never;
    const withUtm = buildOrderBody(values, cart, "key-1", { utmSource: "fb", utmCampaign: "w" });
    expect(withUtm).toMatchObject({ utmSource: "fb", utmCampaign: "w" });
    expect(withUtm).not.toHaveProperty("utmMedium");
    const without = buildOrderBody(values, cart, "key-1", null);
    expect(Object.keys(without).some((k) => k.startsWith("utm"))).toBe(false);
  });
});
