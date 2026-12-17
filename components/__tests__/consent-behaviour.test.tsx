// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("next/script", () => ({
  default: ({ id }: { id: string }) => <script data-testid={id} />,
}));

import { ConsentBanner } from "@/components/consent-banner";
import { ConsentSettingsButton } from "@/components/consent-settings-button";
import { MetaPixel } from "@/components/meta-pixel";
import { CONSENT_KEY, readConsent } from "@/lib/consent";

const PIXEL = "1234567890123456";

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  delete window.fbq;
});

function Shop() {
  return (
    <>
      <ConsentBanner pixelId={PIXEL} />
      <MetaPixel pixelId={PIXEL} />
      <ConsentSettingsButton />
    </>
  );
}

describe("B3 consent behaviour", () => {
  it("before any choice: no script and no event", () => {
    const fbq = vi.fn();
    window.fbq = fbq as never;
    render(<Shop />);
    expect(screen.queryByTestId("meta-pixel")).toBeNull();
    expect(fbq).not.toHaveBeenCalled();
  });

  it("'no thanks' sends no event, and the choice survives a remount (page reload)", () => {
    const fbq = vi.fn();
    window.fbq = fbq as never;
    const first = render(<Shop />);
    fireEvent.click(screen.getByText("لا، شكرًا"));
    first.unmount();
    render(<Shop />);
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.queryByTestId("meta-pixel")).toBeNull();
    expect(fbq).not.toHaveBeenCalled();
  });

  it("'agree' survives a remount: script loads without asking again", () => {
    const first = render(<Shop />);
    fireEvent.click(screen.getByText("موافق"));
    first.unmount();
    render(<Shop />);
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getByTestId("meta-pixel")).toBeTruthy();
  });

  it("the footer button withdraws consent: script gone, banner back, no event afterwards", () => {
    window.localStorage.setItem(CONSENT_KEY, "granted");
    const fbq = vi.fn();
    window.fbq = fbq as never;
    render(<Shop />);
    expect(screen.getByTestId("meta-pixel")).toBeTruthy();
    const before = fbq.mock.calls.length;
    fireEvent.click(screen.getByText(/./, { selector: "button:not([class*='flex-1'])" }));
    expect(readConsent()).toBe("unset");
    expect(screen.queryByTestId("meta-pixel")).toBeNull();
    expect(screen.getByRole("region")).toBeTruthy();
    expect(fbq.mock.calls.length).toBe(before);
  });

  it("a choice made in another tab is followed here", () => {
    render(<Shop />);
    expect(screen.queryByTestId("meta-pixel")).toBeNull();
    act(() => {
      window.localStorage.setItem(CONSENT_KEY, "granted");
      window.dispatchEvent(new Event("storage"));
    });
    expect(screen.getByTestId("meta-pixel")).toBeTruthy();
    act(() => {
      window.localStorage.setItem(CONSENT_KEY, "denied");
      window.dispatchEvent(new Event("storage"));
    });
    expect(screen.queryByTestId("meta-pixel")).toBeNull();
  });

  it("a garbage stored value counts as 'not chosen'", () => {
    window.localStorage.setItem(CONSENT_KEY, "yes please");
    render(<Shop />);
    expect(screen.queryByTestId("meta-pixel")).toBeNull();
    expect(screen.getByRole("region")).toBeTruthy();
  });
});
