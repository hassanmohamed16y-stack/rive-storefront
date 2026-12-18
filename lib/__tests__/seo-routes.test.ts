import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const api = vi.hoisted(() => ({
  getCategories: vi.fn(),
  getProducts: vi.fn(),
  getCollections: vi.fn(),
  getStaticPage: vi.fn(),
}));
vi.mock("@/lib/api", () => api);

import { pageMetadata } from "@/lib/seo-meta";
import { siteJsonLd } from "@/lib/site-jsonld";
import { shopMetadata } from "@/app/shop/page";
import { productSitemapUrls, staticSitemapUrls } from "@/lib/sitemap";

const sitemap = async () => [...(await staticSitemapUrls()), ...(await productSitemapUrls(1))];

function pages(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) pages(p, out);
    else if (n === "page.tsx") out.push(p);
  }
  return out;
}

describe("P3-7-S4-8: every route has its own metadata", () => {
  it("each page (or its layout) exports metadata, and static titles are unique", () => {
    const titles = new Map<string, string>();
    for (const f of pages("app")) {
      const dir = f.slice(0, -"page.tsx".length);
      const sources = [
        readFileSync(f, "utf8"),
        existsSync(dir + "layout.tsx") ? readFileSync(dir + "layout.tsx", "utf8") : "",
      ];
      const joined = sources.join("\n");
      if (f === "app/page.tsx") continue; // the home page uses the root layout metadata on purpose
      expect(joined, f).toMatch(/export (const metadata|async function generateMetadata|function generateMetadata)/);
      for (const m of joined.matchAll(/pageMetadata\(\{\s*title:\s*"([^"]+)"/g)) {
        expect(titles.get(m[1]), `duplicate title "${m[1]}" in ${f} and ${titles.get(m[1])}`).toBeUndefined();
        titles.set(m[1], f);
      }
    }
  });

  it("pageMetadata gives a unique title, description and canonical path", () => {
    const m = pageMetadata({ title: "المتجر", description: "وصف", path: "/shop" });
    expect(m.title).toBe("المتجر | RIVÉ");
    expect(m.description).toBe("وصف");
    expect(m.alternates?.canonical).toBe("/shop");
  });

  it("private pages are noindex", () => {
    const m = pageMetadata({ title: "السلة", path: "/cart", noindex: true });
    expect(m.robots).toMatchObject({ index: false });
  });

  it("filtered/sorted/paged/search shop URLs are noindex and point at /shop", () => {
    for (const q of [
      { search: "x" },
      { sort: "price_asc" },
      { page: "2" },
      { minPrice: "10" },
      { category: "a" },
      { inStockOnly: "true" },
    ]) {
      const m = shopMetadata(q);
      expect(m.robots, JSON.stringify(q)).toMatchObject({ index: false });
      expect(m.alternates?.canonical).toBe("/shop");
    }
    expect(shopMetadata({}).robots).toBeUndefined();
  });

  it("Organization and WebSite structured data exist and are safe to inline", () => {
    const ld = siteJsonLd();
    const types = ld.map((x) => x["@type"]);
    expect(types).toEqual(["Organization", "WebSite"]);
    expect(readFileSync("app/layout.tsx", "utf8")).toMatch(/siteJsonLd\([^)]*\)[\s\S]*replace\(\/</);
  });
});

describe("P3-7-S4-8: sitemap", () => {
  beforeEach(() => {
    api.getCategories.mockResolvedValue([{ slug: "dresses" }]);
    api.getCollections.mockResolvedValue([{ slug: "summer" }]);
    api.getStaticPage.mockImplementation(async (slug: string) => {
      if (slug === "return-policy") return { slug, isPublished: true };
      throw new Error("404");
    });
    api.getProducts.mockResolvedValue({ data: [{ slug: "p1" }], meta: { totalPages: 1 } });
  });

  it("lists collections and static pages, and does not stamp every entry with 'now'", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/collections/summer"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/pages/return-policy"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/pages/faq"))).toBe(false); // not published: would be a 404
    expect(urls.some((u) => u.endsWith("/pages/privacy"))).toBe(false); // placeholder until the owner writes it
    const entries = await sitemap();
    expect(entries.every((e) => e.lastModified === undefined)).toBe(true);
  });
});

describe("P3-7-P2-F-002: CSP rollout plan", () => {
  it("is documented with its phases and linked from the docs index", () => {
    const doc = readFileSync("docs/CSP_ROLLOUT.md", "utf8");
    for (const part of ["CSP_STRICT_REPORT", "nonce", "تراجع"]) expect(doc).toContain(part);
    expect(readFileSync("docs/INDEX.md", "utf8")).toContain("CSP_ROLLOUT.md");
  });
});

describe("P5-5.3: the sitemap lists only URLs that may be indexed", () => {
  it("does not list the category filter URLs (/shop?category=...): they are noindex with canonical /shop", async () => {
    api.getCategories.mockResolvedValue([{ id: "c1", name: "فساتين", slug: "dresses" }]);
    api.getCollections.mockResolvedValue([]);
    api.getStaticPage.mockRejectedValue(new Error("none"));
    api.getProducts.mockResolvedValue({ data: [], meta: { totalPages: 1 } });
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.includes("?"))).toBe(false);
    expect(urls.some((u) => u.endsWith("/shop"))).toBe(true);
  });
});

describe("P5-5.3: the home page declares its own canonical", () => {
  it("app/page.tsx exports metadata with canonical /", async () => {
    const mod = await import("@/app/page");
    expect((mod as { metadata?: { alternates?: { canonical?: string } } }).metadata?.alternates?.canonical).toBe("/");
  });
});
