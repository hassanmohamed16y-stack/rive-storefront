// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

let path = "/products/silk-dress?utm_source=x&email=a@b.c";
vi.mock("next/navigation", () => ({ usePathname: () => path }));

import { VisitCounter } from "@/components/visit-counter";
import { ConsentBanner } from "@/components/consent-banner";
import { writeConsent } from "@/lib/consent";
import { pageTypeOf, referrerKind } from "@/lib/visit";

const fetchMock = vi.fn();
beforeEach(() => {
  window.localStorage.clear();
  fetchMock.mockReset().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetchMock);
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
  path = "/products/silk-dress?utm_source=x&email=a@b.c";
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("D3 visit counter (store)", () => {
  it("sends nothing before the visitor agrees", () => {
    render(<VisitCounter enabled />);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("sends nothing after the visitor declined", () => {
    writeConsent("denied");
    render(<VisitCounter enabled />);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("sends nothing when the owner has not switched it on, even with consent", () => {
    writeConsent("granted");
    render(<VisitCounter enabled={false} />);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("after 'agree' sends category words and a random id only: no path, no query, no cookie", () => {
    writeConsent("granted");
    render(<VisitCounter enabled />);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.example.test/api/v1/visits");
    expect(init.credentials).toBe("omit");
    const body = JSON.parse(init.body);
    expect(Object.keys(body).sort()).toEqual(["pageType", "referrer", "viewId"]);
    expect(body.pageType).toBe("product");
    expect(body.viewId).toMatch(/^[0-9a-f]{32}$/);
    const raw = JSON.stringify([url, init]);
    expect(raw).not.toMatch(/silk|utm_source|email|a@b/);
  });
  it("stops counting when the visitor withdraws consent", () => {
    writeConsent("granted");
    const { rerender } = render(<VisitCounter enabled />);
    fetchMock.mockClear();
    writeConsent("denied");
    path = "/cart";
    rerender(<VisitCounter enabled />);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("a failing request never throws", () => {
    writeConsent("granted");
    fetchMock.mockRejectedValue(new Error("offline"));
    expect(() => render(<VisitCounter enabled />)).not.toThrow();
  });
});

describe("D3 consent banner with the counter", () => {
  it("is shown for the counter alone, with its own wording, and is hidden when the counter is off and there is no pixel", () => {
    const { container, rerender } = render(<ConsentBanner pixelId={null} analytics={false} />);
    expect(container.innerHTML).toBe("");
    rerender(<ConsentBanner pixelId={null} analytics />);
    expect(container.textContent).toContain("بنعدّ الزيارات");
    expect(container.textContent).not.toContain("Meta");
  });
});

describe("D3 category words", () => {
  it("page types come from the path only", () => {
    expect(pageTypeOf("/")).toBe("home");
    expect(pageTypeOf("/products/a?x=1")).toBe("product");
    expect(pageTypeOf("/categories/dresses")).toBe("category");
    expect(pageTypeOf("/collections/new")).toBe("collection");
    expect(pageTypeOf("/cart")).toBe("cart");
    expect(pageTypeOf("/checkout/payment")).toBe("checkout");
    expect(pageTypeOf("/pages/privacy")).toBe("page");
    expect(pageTypeOf("/orders/track")).toBe("other");
  });
  it("referrers are reduced to a word", () => {
    expect(referrerKind("", "shop.test")).toBe("direct");
    expect(referrerKind("https://shop.test/a", "shop.test")).toBe("internal");
    expect(referrerKind("https://www.google.com/search?q=secret", "shop.test")).toBe("search");
    expect(referrerKind("https://l.facebook.com/l.php?u=x", "shop.test")).toBe("social");
    expect(referrerKind("https://www.instagram.com/", "shop.test")).toBe("social");
    expect(referrerKind("https://blog.example/post", "shop.test")).toBe("other");
    expect(referrerKind("not a url", "shop.test")).toBe("other");
  });
});
