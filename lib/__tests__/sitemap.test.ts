import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getCollections: vi.fn(),
  getProducts: vi.fn(),
  getStaticPage: vi.fn(),
}));
vi.mock("@/lib/api", () => api);

import { GET as indexRoute } from "@/app/sitemap.xml/route";
import { GET as childRoute } from "@/app/sitemap/[file]/route";
import {
  PRODUCTS_PER_SITEMAP,
  parseProductSitemapFile,
  productSitemapCount,
  renderUrlset,
  toLastmod,
} from "@/lib/sitemap";

/** A fake catalogue of `n` products served the way the API pages them (limit/page, oldest first). */
function catalogue(n: number, updatedAt: string | null = "2026-03-01T10:00:00.000Z") {
  api.getProducts.mockImplementation(async (params: { page?: number; limit?: number }) => {
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const start = (page - 1) * limit;
    const data = Array.from({ length: Math.max(0, Math.min(limit, n - start)) }, (_, i) => ({
      slug: `p${start + i + 1}`,
      ...(updatedAt ? { updatedAt } : {}),
    }));
    return { data, meta: { page, limit, total: n, totalPages: Math.max(1, Math.ceil(n / limit)) } };
  });
}

const child = (file: string) =>
  childRoute(new Request("https://riveeg.com/sitemap/" + file), { params: Promise.resolve({ file }) });
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

beforeEach(() => {
  vi.clearAllMocks();
  api.getCollections.mockResolvedValue([{ slug: "summer" }]);
  api.getStaticPage.mockImplementation(async (slug: string) => {
    if (slug === "faq") return { slug, isPublished: true };
    throw new Error("404");
  });
});

describe("sitemap index and paged product sitemaps", () => {
  it("0 products: the index lists only the fixed pages file, and no product file exists", async () => {
    catalogue(0);
    const res = await indexRoute();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");
    const xml = await res.text();
    expect(xml).toContain("<sitemapindex");
    expect(locs(xml)).toEqual(["https://riveeg.com/sitemap/pages.xml"]);
    expect((await child("products-1.xml")).status).toBe(404);
  });

  it("1 product: one product file with that product", async () => {
    catalogue(1);
    expect(locs(await (await indexRoute()).text())).toEqual([
      "https://riveeg.com/sitemap/pages.xml",
      "https://riveeg.com/sitemap/products-1.xml",
    ]);
    const urls = locs(await (await child("products-1.xml")).text());
    expect(urls).toEqual(["https://riveeg.com/product/p1"]);
    expect((await child("products-2.xml")).status).toBe(404);
  });

  it("exactly one page of products: one file with every product, no empty second file", async () => {
    catalogue(PRODUCTS_PER_SITEMAP);
    expect(locs(await (await indexRoute()).text())).toHaveLength(2);
    const urls = locs(await (await child("products-1.xml")).text());
    expect(urls).toHaveLength(PRODUCTS_PER_SITEMAP);
    expect(urls[0]).toBe("https://riveeg.com/product/p1");
    expect(urls.at(-1)).toBe(`https://riveeg.com/product/p${PRODUCTS_PER_SITEMAP}`);
    expect((await child("products-2.xml")).status).toBe(404);
  });

  it("more than one page: every product is listed exactly once across the files (beyond the old 2,000 cap)", async () => {
    const total = 2 * PRODUCTS_PER_SITEMAP + 37; // 3 files, the last one short
    catalogue(total);
    const index = locs(await (await indexRoute()).text());
    expect(index).toEqual([
      "https://riveeg.com/sitemap/pages.xml",
      "https://riveeg.com/sitemap/products-1.xml",
      "https://riveeg.com/sitemap/products-2.xml",
      "https://riveeg.com/sitemap/products-3.xml",
    ]);
    const all: string[] = [];
    for (const n of [1, 2, 3]) all.push(...locs(await (await child(`products-${n}.xml`)).text()));
    expect(all).toHaveLength(total);
    expect(new Set(all).size).toBe(total);
    expect(all.at(-1)).toBe(`https://riveeg.com/product/p${total}`);
    expect((await child("products-4.xml")).status).toBe(404);
  });

  it("every product URL carries its own lastmod; a missing or unreadable date is left out", async () => {
    catalogue(2, "2026-03-01T10:00:00Z");
    const xml = await (await child("products-1.xml")).text();
    expect(xml.match(/<lastmod>2026-03-01T10:00:00.000Z<\/lastmod>/g)).toHaveLength(2);
    catalogue(2, null);
    expect(await (await child("products-1.xml")).text()).not.toContain("<lastmod>");
    expect(toLastmod("not a date")).toBeUndefined();
    expect(toLastmod(undefined)).toBeUndefined();
    expect(toLastmod("2026-03-01")).toBe("2026-03-01T00:00:00.000Z");
  });

  it("the fixed pages file lists the main pages, collections and published pages, never private pages", async () => {
    catalogue(5);
    const urls = locs(await (await child("pages.xml")).text());
    expect(urls).toContain("https://riveeg.com");
    expect(urls).toContain("https://riveeg.com/shop");
    expect(urls).toContain("https://riveeg.com/collections/summer");
    expect(urls).toContain("https://riveeg.com/pages/faq");
    expect(urls.some((u) => /checkout|cart|orders|track|\?/.test(u))).toBe(false);
    expect(urls.some((u) => u.includes("/product/"))).toBe(false);
  });

  it("a read failure answers 503 (never a half-empty file served as complete)", async () => {
    api.getProducts.mockRejectedValue(new Error("down"));
    expect((await indexRoute()).status).toBe(503);
    expect((await child("products-1.xml")).status).toBe(503);
  });

  it("unknown file names are 404", async () => {
    catalogue(10);
    for (const f of ["products-0.xml", "products-x.xml", "products-1.txt", "other.xml", "products-01.xml"]) {
      expect((await child(f)).status, f).toBe(404);
    }
  });

  it("helpers", () => {
    expect(productSitemapCount(0)).toBe(0);
    expect(productSitemapCount(1)).toBe(1);
    expect(productSitemapCount(PRODUCTS_PER_SITEMAP)).toBe(1);
    expect(productSitemapCount(PRODUCTS_PER_SITEMAP + 1)).toBe(2);
    expect(parseProductSitemapFile("products-12.xml")).toBe(12);
    expect(parseProductSitemapFile("products-0.xml")).toBeNull();
  });

  it("escapes characters that would break the XML", () => {
    const xml = renderUrlset([{ url: "https://riveeg.com/product/a&b", changeFrequency: "weekly", priority: 0.8 }]);
    expect(xml).toContain("a&amp;b");
  });
});

describe("indexing flag", () => {
  it("robots.txt points to the index only when indexing is on (the flag stays off by default)", async () => {
    vi.resetModules();
    vi.doMock("@/lib/seo", async (orig) => ({
      ...(await orig<typeof import("@/lib/seo")>()),
      SEARCH_INDEXING_ENABLED: true,
    }));
    const on = (await import("@/app/robots")).default();
    expect(on.sitemap).toBe("https://riveeg.com/sitemap.xml");
    vi.resetModules();
    vi.doUnmock("@/lib/seo");
    const off = (await import("@/app/robots")).default();
    expect(off.sitemap).toBeUndefined();
  });
});
