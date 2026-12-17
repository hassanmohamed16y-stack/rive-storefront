// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeConsent } from "../consent";
import { track, trackPurchaseOnce, validPixelId } from "../pixel";

beforeEach(() => {
  window.localStorage.clear();
  writeConsent("granted");
});
afterEach(() => {
  delete window.fbq;
});

describe("Meta Pixel", () => {
  it("accepts only the plain Pixel number", () => {
    expect(validPixelId("1234567890123456")).toBe("1234567890123456");
    expect(validPixelId(" 1234567890123456 ")).toBe("1234567890123456");
    expect(validPixelId("")).toBeNull();
    expect(validPixelId(null)).toBeNull();
    expect(validPixelId("123")).toBeNull();
    expect(validPixelId("1234567890');alert(1);//")).toBeNull();
  });

  it("does nothing when the pixel is off or blocked", () => {
    expect(() => track("PageView")).not.toThrow();
    window.fbq = vi.fn(() => {
      throw new Error("blocked");
    }) as never;
    expect(() => track("PageView")).not.toThrow();
  });

  it("counts a purchase once per order, with its value in EGP and the order number as event id", () => {
    const fbq = vi.fn();
    window.fbq = fbq as never;
    trackPurchaseOnce("RIV-1", 350);
    trackPurchaseOnce("RIV-1", 350);
    expect(fbq).toHaveBeenCalledTimes(1);
    expect(fbq).toHaveBeenCalledWith("track", "Purchase", expect.objectContaining({ value: 350, currency: "EGP" }), {
      eventID: "purchase-RIV-1",
    });
    trackPurchaseOnce("RIV-2", 100);
    expect(fbq).toHaveBeenCalledTimes(2);
  });

  it("RIV-REV-038: sends nothing after consent is withdrawn, even though window.fbq is still loaded", () => {
    const fbq = vi.fn();
    window.fbq = fbq as never;
    track("PageView");
    expect(fbq).toHaveBeenCalledTimes(1);
    writeConsent("denied");
    track("ViewContent", { content_ids: ["a"] });
    track("AddToCart");
    track("InitiateCheckout");
    trackPurchaseOnce("RIV-9", 200);
    expect(fbq).toHaveBeenCalledTimes(1);
    // the purchase was not marked as sent, so it can still be counted if the visitor agrees later
    expect(window.localStorage.getItem("rive_px_purchase_RIV-9")).toBeNull();
    writeConsent("unset");
    track("PageView");
    expect(fbq).toHaveBeenCalledTimes(1);
  });
});
