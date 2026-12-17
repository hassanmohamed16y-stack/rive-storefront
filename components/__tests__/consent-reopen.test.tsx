// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import { ConsentBanner } from "@/components/consent-banner";
import { Footer } from "@/components/footer";
import { readConsent, writeConsent } from "@/lib/consent";
import { track } from "@/lib/pixel";
import type { PublicSiteSettings } from "@/lib/types";

const PIXEL = "1234567890123456";
const settings = { metaPixelId: PIXEL } as PublicSiteSettings;

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("P3-7-S4-4: the ad choice can be changed after the first answer", () => {
  it("the footer offers 'ad settings' only when the store has a Pixel", () => {
    const { rerender } = render(<Footer settings={null} />);
    expect(screen.queryByText("إعدادات الإعلانات")).toBeNull();
    rerender(<Footer settings={settings} />);
    expect(screen.getByText("إعدادات الإعلانات")).toBeTruthy();
  });

  it("after 'agree', the footer control brings the banner back and 'no thanks' stops events", () => {
    const fbq = vi.fn();
    window.fbq = fbq as never;
    render(
      <>
        <ConsentBanner pixelId={PIXEL} />
        <Footer settings={settings} />
      </>,
    );
    fireEvent.click(screen.getByText("موافق"));
    expect(screen.queryByRole("region")).toBeNull();
    track("PageView");
    expect(fbq).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("إعدادات الإعلانات"));
    expect(screen.getByRole("region")).toBeTruthy();
    expect(readConsent()).toBe("unset");

    fireEvent.click(screen.getByText("لا، شكرًا"));
    expect(readConsent()).toBe("denied");
    track("PageView");
    expect(fbq).toHaveBeenCalledTimes(1);
    writeConsent("unset");
  });
});
