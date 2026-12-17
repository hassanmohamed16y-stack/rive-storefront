import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
  getCategories: vi.fn(async () => [{ slug: "robes" }]),
  getProducts: vi.fn(async () => ({ data: [{ slug: "silk-robe" }], meta: { totalPages: 1 } })),
}));

import sitemap from "@/app/sitemap";
import { getProducts } from "@/lib/api";

describe("sitemap", () => {
  it("lists the main pages and products with full links (category filters are noindex, so not listed: P5)", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain("https://riveeg.com");
    expect(urls).toContain("https://riveeg.com/shop");
    expect(urls).not.toContain("https://riveeg.com/shop?category=robes");
    expect(urls).toContain("https://riveeg.com/product/silk-robe");
    expect(urls.some((u) => /checkout|cart|orders|track/.test(u))).toBe(false);
  });

  it("still works when the backend is down", async () => {
    vi.mocked(getProducts).mockRejectedValueOnce(new Error("down"));
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain("https://riveeg.com/shop");
  });
});
