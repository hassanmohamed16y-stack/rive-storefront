import { describe, expect, it } from "vitest";
import { breadcrumbJsonLd, productJsonLd } from "@/lib/product-seo";
import { siteJsonLd } from "@/lib/site-jsonld";
import { extractJsonLd, validateJsonLd } from "@/lib/jsonld-rules";
import type { Product } from "@/lib/types";

const product = {
  id: "p1",
  name: "روب حرير",
  slug: "silk-robe",
  description: "<p>روب</p>",
  shortDescription: null,
  price: "850.00",
  compareAtPrice: null,
  isFeatured: false,
  category: { id: "c1", name: "روب", slug: "robes" },
  images: [{ id: "i1", url: "https://res.cloudinary.com/x/image/upload/a.jpg", altText: null, isPrimary: true }],
  variants: [{ id: "v1", sku: "ROBE-M", colorHex: "#000", size: "M", price: "850.00", stock: 3, isAvailable: true }],
} as unknown as Product;

describe("P5 structured data is valid (local rules)", () => {
  it("Product, BreadcrumbList, Organization and WebSite built by the store have no problems", () => {
    expect(validateJsonLd(productJsonLd(product))).toEqual([]);
    expect(validateJsonLd(breadcrumbJsonLd(product))).toEqual([]);
    for (const node of siteJsonLd()) expect(validateJsonLd(node)).toEqual([]);
  });

  it("the Organization carries the logo and social profiles from the dashboard, only when they are real http(s) addresses", () => {
    const [org] = siteJsonLd({
      logoUrl: "https://res.cloudinary.com/x/image/upload/logo.png",
      facebookUrl: "https://facebook.com/rive",
      instagramUrl: "javascript:alert(1)",
      tiktokUrl: null,
    });
    expect(org.logo).toBe("https://res.cloudinary.com/x/image/upload/logo.png");
    expect(org.sameAs).toEqual(["https://facebook.com/rive"]);
    expect(validateJsonLd(org)).toEqual([]);
    const [bare] = siteJsonLd(null);
    expect(bare).not.toHaveProperty("logo");
    expect(bare).not.toHaveProperty("sameAs");
  });

  it("the rules do catch broken data", () => {
    const ld = productJsonLd(product) as unknown as Record<string, unknown>;
    expect(validateJsonLd({ ...ld, name: "" })).toContain("$: Product.name is required");
    expect(validateJsonLd({ ...ld, offers: { ...(ld.offers as object), price: "850" } }).join()).toContain(
      "Offer.price",
    );
    expect(validateJsonLd({ ...ld, offers: { ...(ld.offers as object), availability: "InStock" } }).join()).toContain(
      "availability",
    );
    expect(validateJsonLd({ ...ld, image: [] }).join()).toContain("image");
    expect(validateJsonLd({ "@type": "Thing", "@context": "https://schema.org" }).join()).toContain("unexpected");
  });

  it("extractJsonLd reads every block of a page and reports invalid JSON", () => {
    const html =
      '<script type="application/ld+json">{"a":1}</script><p/><script type="application/ld+json">{oops</script>';
    const r = extractJsonLd(html);
    expect(r.nodes).toEqual([{ a: 1 }]);
    expect(r.problems).toHaveLength(1);
  });
});
