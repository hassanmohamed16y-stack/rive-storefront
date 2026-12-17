// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("next/script", () => ({
  default: ({ id }: { id: string }) => <script data-testid={id} />,
}));

import { ConsentBanner } from "@/components/consent-banner";
import { MetaPixel } from "@/components/meta-pixel";
import { CONSENT_KEY, readConsent, writeConsent } from "@/lib/consent";

const PIXEL = "1234567890123456";

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("ad consent", () => {
  it("shows the banner only when there is a Pixel ID and no choice yet", () => {
    const { rerender } = render(<ConsentBanner pixelId={null} />);
    expect(screen.queryByRole("region")).toBeNull();
    rerender(<ConsentBanner pixelId={PIXEL} />);
    expect(screen.getByRole("region")).toBeTruthy();
  });

  it("does not load the Pixel before the visitor agrees", () => {
    render(<MetaPixel pixelId={PIXEL} />);
    expect(screen.queryByTestId("meta-pixel")).toBeNull();
  });

  it("loads the Pixel after 'agree' and remembers the choice", () => {
    render(
      <>
        <ConsentBanner pixelId={PIXEL} />
        <MetaPixel pixelId={PIXEL} />
      </>,
    );
    fireEvent.click(screen.getByText("موافق"));
    expect(screen.getByTestId("meta-pixel")).toBeTruthy();
    expect(screen.queryByRole("region")).toBeNull();
    expect(window.localStorage.getItem(CONSENT_KEY)).toBe("granted");
  });

  it("keeps the Pixel off after 'no thanks' and hides the banner", () => {
    render(
      <>
        <ConsentBanner pixelId={PIXEL} />
        <MetaPixel pixelId={PIXEL} />
      </>,
    );
    fireEvent.click(screen.getByText("لا، شكرًا"));
    expect(screen.queryByTestId("meta-pixel")).toBeNull();
    expect(screen.queryByRole("region")).toBeNull();
    expect(readConsent()).toBe("denied");
  });

  it("withdrawing consent removes the Pixel again", () => {
    writeConsent("granted");
    render(<MetaPixel pixelId={PIXEL} />);
    expect(screen.getByTestId("meta-pixel")).toBeTruthy();
    act(() => writeConsent("denied"));
    expect(screen.queryByTestId("meta-pixel")).toBeNull();
  });

  it("treats blocked storage as 'not agreed'", () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readConsent()).toBe("unset");
    spy.mockRestore();
  });
});
