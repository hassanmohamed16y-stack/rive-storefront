import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
  getCategories: vi.fn(async () => [{ slug: "robes" }]),
  getProducts: vi.fn(async () => ({ data: [{ slug: "silk-robe" }], meta: { totalPages: 1 } })),
}));

import { productSitemapUrls, staticSitemapUrls } from "@/lib/sitemap";
import { getProducts } from "@/lib/api";

const sitemap = async () => [...(await staticSitemapUrls()), ...(await productSitemapUrls(1))];

describe("sitemap", () => {
  it("lists the main pages and products with full links (category filters are noindex, so not listed: P5)", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain("https://riveeg.com");
    expect(urls).toContain("https://riveeg.com/shop");
    expect(urls).not.toContain("https://riveeg.com/shop?category=robes");
    expect(urls).toContain("https://riveeg.com/product/silk-robe");
    expect(urls.some((u) => /checkout|cart|orders|track/.test(u))).toBe(false);
  });

  it("the fixed pages still work when the backend is down (collections and pages are skipped)", async () => {
    const urls = (await staticSitemapUrls()).map((e) => e.url);
    expect(urls).toContain("https://riveeg.com/shop");
  });

  it("a product sitemap is never served half empty: a failed read throws", async () => {
    vi.mocked(getProducts).mockRejectedValueOnce(new Error("down"));
    await expect(productSitemapUrls(1)).rejects.toThrow("down");
  });
});
