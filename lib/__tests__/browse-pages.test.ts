import { describe, expect, it } from "vitest";
import type { Product, ProductVariant } from "@/lib/types";
import { discountPercent, decimalToCents } from "@/lib/money";
import { parsePage, parsePrice, filterInStockProducts, filterDiscountProducts, mapSortParams } from "@/app/shop/page";
import { areAllSizesNull, getUniqueColorHexes, getUniqueSizes } from "@/components/variant-selector";
import { findMatchingVariant } from "@/components/product-details";
import { addItem, emptyCart } from "@/lib/cart";

describe("searchParams conversion & validation", () => {
  it("parses valid page numbers", () => {
    expect(parsePage("1")).toBe(1);
    expect(parsePage("5")).toBe(5);
  });

  it("handles invalid or missing page numbers by defaulting to 1", () => {
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage("-2")).toBe(1);
    expect(parsePage("0")).toBe(1);
  });

  it("validates price strings correctly", () => {
    expect(parsePrice("100")).toBe("100");
    expect(parsePrice("199.99")).toBe("199.99");
    expect(parsePrice("0.5")).toBe("0.5");
    expect(parsePrice("abc")).toBeUndefined();
    expect(parsePrice("-50")).toBeUndefined();
    expect(parsePrice(undefined)).toBeUndefined();
  });
});

describe("Discount percentage calculation", () => {
  it("calculates discount percentage correctly when compareAtPrice > price", () => {
    expect(discountPercent("150.00", "200.00")).toBe(25);
    expect(discountPercent("80.00", "100.00")).toBe(20);
  });

  it("returns null when compareAtPrice is null or undefined", () => {
    expect(discountPercent("100.00", null)).toBeNull();
    expect(discountPercent("100.00", undefined)).toBeNull();
  });

  it("returns null when compareAtPrice is equal to or less than price", () => {
    expect(discountPercent("100.00", "100.00")).toBeNull();
    expect(discountPercent("120.00", "100.00")).toBeNull();
    expect(discountPercent("100.00", "0")).toBeNull();
  });
});

describe("Product & Variant availability and selection", () => {
  const mockVariants: ProductVariant[] = [
    {
      id: "v1",
      sku: "SKU-RED-S",
      colorHex: "#FF0000",
      size: "S",
      price: "150.00",
      stock: 5,
      isAvailable: true,
    },
    {
      id: "v2",
      sku: "SKU-RED-M",
      colorHex: "#FF0000",
      size: "M",
      price: "150.00",
      stock: 0,
      isAvailable: false,
    },
    {
      id: "v3",
      sku: "SKU-BLUE-S",
      colorHex: "#0000FF",
      size: "S",
      price: "160.00",
      stock: 2,
      isAvailable: true,
    },
  ];

  it("identifies unique color hexes and sizes", () => {
    expect(getUniqueColorHexes(mockVariants)).toEqual(["#FF0000", "#0000FF"]);
    expect(getUniqueSizes(mockVariants)).toEqual(["S", "M"]);
  });

  it("detects when all variants have size === null", () => {
    const nullSizeVariants: ProductVariant[] = [
      {
        id: "v1",
        sku: "SKU1",
        colorHex: "#000",
        size: null,
        price: "100",
        stock: 10,
        isAvailable: true,
      },
    ];
    expect(areAllSizesNull(nullSizeVariants)).toBe(true);
    expect(areAllSizesNull(mockVariants)).toBe(false);
  });

  it("finds matching variant by colorHex and size", () => {
    const match = findMatchingVariant(mockVariants, "#FF0000", "S");
    expect(match?.id).toBe("v1");
  });

  it("falls back gracefully when exact size/color combination is not found", () => {
    const match = findMatchingVariant(mockVariants, "#0000FF", "M");
    expect(match?.id).toBe("v3"); // falls back to available blue variant
  });
});

describe("Local stock and discount filtering", () => {
  const sampleProducts: Product[] = [
    {
      id: "p1",
      name: "بيجاما حرير بيضاء",
      slug: "white-silk-pajamas",
      price: "300.00",
      compareAtPrice: "350.00",
      shortDescription: "",
      description: "",
      category: { name: "بيجامات", slug: "pajamas" },
      images: [],
      variants: [
        {
          id: "v1",
          sku: "S1",
          colorHex: "#FFF",
          size: "M",
          price: "300.00",
          stock: 0,
          isAvailable: false,
        },
      ],
    },
    {
      id: "p2",
      name: "روب قطني رمادي",
      slug: "grey-cotton-robe",
      price: "150.00",
      compareAtPrice: null,
      shortDescription: "",
      description: "",
      category: { name: "أرداء", slug: "robes" },
      images: [],
      variants: [
        {
          id: "v2",
          sku: "S2",
          colorHex: "#888",
          size: "L",
          price: "150.00",
          stock: 4,
          isAvailable: true,
        },
      ],
    },
    {
      id: "p3",
      name: "قميص نوم ساتان أسود",
      slug: "black-satin-nightgown",
      price: "220.00",
      compareAtPrice: "250.00",
      shortDescription: "",
      description: "",
      category: { name: "قمصان نوم", slug: "nightgowns" },
      images: [],
      variants: [
        {
          id: "v3",
          sku: "S3",
          colorHex: "#000",
          size: "S",
          price: "220.00",
          stock: 10,
          isAvailable: true,
        },
      ],
    },
  ];

  it("filters out out-of-stock products", () => {
    const inStock = filterInStockProducts(sampleProducts);
    expect(inStock.map((p) => p.id)).toEqual(["p2", "p3"]);
  });

  it("filters discounted products where compareAtPrice > price", () => {
    const discounted = filterDiscountProducts(sampleProducts);
    expect(discounted.map((p) => p.id)).toEqual(["p1", "p3"]);
  });

  it("maps sort searchParams to backend sortBy and sortOrder", () => {
    expect(mapSortParams("price-asc")).toEqual({ sortBy: "price", sortOrder: "asc" });
    expect(mapSortParams("price-desc")).toEqual({ sortBy: "price", sortOrder: "desc" });
    expect(mapSortParams("name")).toEqual({ sortBy: "name", sortOrder: "asc" });
    expect(mapSortParams(undefined)).toEqual({});
  });
});

describe("Cart item construction from selected variant", () => {
  it("constructs cart item with required fields and adds to cart", () => {
    const variant: ProductVariant = {
      id: "v-selected-123",
      sku: "SKU-SATIN-RED",
      colorHex: "#D32F2F",
      size: "M",
      price: "199.99",
      stock: 8,
      isAvailable: true,
    };

    const cart = emptyCart();
    const unitPriceCents = decimalToCents(variant.price);

    const updated = addItem(
      cart,
      {
        variantId: variant.id,
        productId: "prod-456",
        slug: "satin-dress",
        name: "فستان ساتان أحمر",
        imageUrl: "https://example.com/image.jpg",
        size: variant.size,
        colorHex: variant.colorHex ?? "",
        unitPriceCents,
        maxStock: variant.stock,
      },
      2,
    );

    expect(updated.items).toHaveLength(1);
    const item = updated.items[0];
    expect(item.variantId).toBe("v-selected-123");
    expect(item.productId).toBe("prod-456");
    expect(item.slug).toBe("satin-dress");
    expect(item.name).toBe("فستان ساتان أحمر");
    expect(item.size).toBe("M");
    expect(item.colorHex).toBe("#D32F2F");
    expect(item.unitPriceCents).toBe(19999);
    expect(item.quantity).toBe(2);
    expect(item.maxStock).toBe(8);
  });
});
