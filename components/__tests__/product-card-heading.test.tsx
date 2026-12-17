// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "@testing-library/react";
import { ProductCard } from "@/components/product-card";
import type { Product } from "@/lib/types";

const product = {
  id: "p1",
  name: "Luna set",
  slug: "luna-set",
  price: "100",
  compareAtPrice: null,
  images: [{ url: "https://res.cloudinary.com/x/a.jpg", altText: "Luna", isPrimary: true }],
  variants: [{ id: "v1", sku: "S", price: "100", stock: 3, isAvailable: true }],
} as unknown as Product;

afterEach(cleanup);
describe("ProductCard heading level (document outline)", () => {
  it("is an h3 by default (grid under a section h2)", () => {
    render(<ProductCard product={product} />);
    expect(screen.getByRole("heading", { level: 3, name: "Luna set" })).toBeTruthy();
  });

  it("is an h2 when the grid sits directly under the page h1, so no heading level is skipped", () => {
    render(<ProductCard product={product} headingLevel={2} />);
    expect(screen.getByRole("heading", { level: 2, name: "Luna set" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
  });
});
