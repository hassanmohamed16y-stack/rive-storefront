import { describe, expect, it } from "vitest";
import { breadcrumbJsonLd, productJsonLd, shareDescription } from "@/lib/product-seo";
import type { Product } from "@/lib/types";

const product = (over: Partial<Product> = {}): Product => ({
  id: "p1",
  name: "روب ستان",
  slug: "satin-robe",
  price: "850.00",
  compareAtPrice: null,
  shortDescription: "روب ستان ناعم",
  description: "<p>روب ستان ناعم</p>",
  category: { name: "روبات", slug: "robes" },
  images: [{ url: "https://res.cloudinary.com/x/robe.jpg", isPrimary: true, altText: null }],
  variants: [{ id: "v1", sku: "ROBE-M", colorHex: "#000", size: "M", price: "850.00", stock: 3, isAvailable: true }],
  ...over,
});

describe("product structured data for Google", () => {
  it("gives price as a number in EGP, stock, brand and a full link", () => {
    const ld = productJsonLd(product());
    expect(ld["@type"]).toBe("Product");
    expect(ld.url).toBe("https://riveeg.com/product/satin-robe");
    expect(ld.sku).toBe("ROBE-M");
    expect(ld.brand).toEqual({ "@type": "Brand", name: "RIVÉ" });
    expect(ld.offers.price).toBe(850);
    expect(ld.offers.priceCurrency).toBe("EGP");
    expect(ld.offers.availability).toBe("https://schema.org/InStock");
  });

  it("says out of stock when no size is available", () => {
    const ld = productJsonLd(
      product({
        variants: [
          { id: "v1", sku: "ROBE-M", colorHex: "#000", size: "M", price: "850.00", stock: 0, isAvailable: false },
        ],
      }),
    );
    expect(ld.offers.availability).toBe("https://schema.org/OutOfStock");
  });

  it("P5: a size flagged available but with no stock left is OutOfStock, as the product page shows it", () => {
    const ld = productJsonLd(
      product({
        variants: [
          { id: "v1", sku: "ROBE-M", colorHex: "#000", size: "M", price: "850.00", stock: 0, isAvailable: true },
          { id: "v2", sku: "ROBE-L", colorHex: "#000", size: "L", price: "850.00", stock: 2, isAvailable: false },
        ],
      }),
    );
    expect(ld.offers.availability).toBe("https://schema.org/OutOfStock");
  });

  it("P5: a product without a photo still has an image (the store share picture): Google requires one", () => {
    const ld = productJsonLd(product({ images: [] }));
    expect(ld.image).toEqual(["https://riveeg.com/opengraph-image"]);
  });

  it("share text is plain and short", () => {
    expect(shareDescription("<p>كلام</p>   كتير")).toBe("كلام كتير");
    expect(shareDescription("أ".repeat(300))!.length).toBe(158);
    expect(shareDescription("")).toBeUndefined();
  });
});

describe("breadcrumb structured data", () => {
  it("lists home > category > product with positions 1..3 and absolute links", () => {
    const ld = breadcrumbJsonLd({ ...product(), category: { id: "c1", name: "روب", slug: "robes" } } as never);
    expect(ld["@type"]).toBe("BreadcrumbList");
    expect(ld.itemListElement.map((i) => [i.position, i.name, i.item])).toEqual([
      [1, "الرئيسية", "https://riveeg.com/"],
      [2, "روب", "https://riveeg.com/shop?category=robes"],
      [3, expect.any(String), "https://riveeg.com/product/satin-robe"],
    ]);
  });

  it("without a category it is home > product, and the slug is URL-encoded", () => {
    const ld = breadcrumbJsonLd({ ...product(), category: undefined, slug: "فستان سهرة" } as never);
    expect(ld.itemListElement).toHaveLength(2);
    expect(ld.itemListElement[1].item).toBe(`https://riveeg.com/product/${encodeURIComponent("فستان سهرة")}`);
  });
});
