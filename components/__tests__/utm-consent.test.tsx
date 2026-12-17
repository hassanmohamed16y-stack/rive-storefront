// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/shop" }));

import { UtmCapture } from "@/components/utm-capture";
import { writeConsent } from "@/lib/consent";
import { UTM_STORAGE_KEY } from "@/lib/utm";

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState({}, "", "/shop?utm_source=ad&utm_campaign=winter");
});
afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
});

describe("campaign tags follow the cookie choice", () => {
  it("stores nothing before the visitor chooses", () => {
    render(<UtmCapture />);
    expect(window.localStorage.getItem(UTM_STORAGE_KEY)).toBeNull();
  });

  it("stores nothing after a refusal and removes tags saved earlier", () => {
    window.localStorage.setItem(UTM_STORAGE_KEY, JSON.stringify({ utmSource: "old", capturedAt: Date.now() }));
    writeConsent("denied");
    render(<UtmCapture />);
    expect(window.localStorage.getItem(UTM_STORAGE_KEY)).toBeNull();
  });

  it("stores the tags once the visitor agrees, including when they agree after landing", () => {
    render(<UtmCapture />);
    expect(window.localStorage.getItem(UTM_STORAGE_KEY)).toBeNull();
    act(() => writeConsent("granted"));
    expect(JSON.parse(window.localStorage.getItem(UTM_STORAGE_KEY) as string)).toMatchObject({
      utmSource: "ad",
      utmCampaign: "winter",
    });
  });
});
