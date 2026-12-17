// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ProductDetails } from "../product-details";
import type { Product } from "@/lib/types";

vi.mock("@/components/cart-context", () => ({ useCart: () => ({ add: vi.fn() }) }));
vi.mock("@/components/store-image", () => ({ StoreImage: () => null }));

const product = {
  id: "p1",
  name: "طقم هدوء",
  slug: "calm",
  price: "300.00",
  compareAtPrice: null,
  shortDescription: "",
  description: "",
  category: { id: "c1", name: "بيجامات", slug: "pajamas" },
  images: [],
  variants: [],
} as unknown as Product;

// Vitest runs without globals, so Testing Library does not unmount by itself. Without this every rendered tree
// stayed mounted when the test file ended, and React's scheduled work (effects, update priority lookup that reads
// `window`) could still fire after the jsdom environment had been torn down: "ReferenceError: window is not
// defined" as an unhandled error that fails the whole run although every test passed (F-01). All other
// component test files already do this.
afterEach(cleanup);

describe("ProductDetails extras", () => {
  it("shows breadcrumb and policy links", () => {
    render(<ProductDetails product={product} hasReturnPolicy hasFaq />);
    expect(screen.getByRole("navigation", { name: "مسار التصفح" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "سياسة الاسترجاع" }).getAttribute("href")).toBe("/pages/return-policy");
    expect(screen.getByRole("link", { name: "الأسئلة الشائعة" }).getAttribute("href")).toBe("/pages/faq");
  });

  it("E3: the policy and FAQ links are absent when the owner has not written those pages", () => {
    render(<ProductDetails product={product} />);
    expect(screen.queryByRole("link", { name: "سياسة الاسترجاع" })).toBeNull();
    expect(screen.queryByRole("link", { name: "الأسئلة الشائعة" })).toBeNull();
  });

  it("shows WhatsApp ask button only when a number exists", () => {
    const { rerender } = render(<ProductDetails product={product} whatsappNumber="+20 100 000 0000" />);
    const link = screen.getByRole("link", { name: "اسألي عن المنتج على واتساب" });
    expect(link.getAttribute("href")).toContain("https://wa.me/201000000000");
    rerender(<ProductDetails product={product} whatsappNumber={null} />);
    expect(screen.queryByRole("link", { name: "اسألي عن المنتج على واتساب" })).toBeNull();
  });

  it("shows the discreet-packaging line only when the owner wrote one", () => {
    const { rerender } = render(<ProductDetails product={product} packagingNote="تغليف مُحكم وبدون أي شعارات خارجية" />);
    expect(screen.getByTestId("packaging-note").textContent).toBe("تغليف مُحكم وبدون أي شعارات خارجية");
    rerender(<ProductDetails product={product} packagingNote={null} />);
    expect(screen.queryByTestId("packaging-note")).toBeNull();
    rerender(<ProductDetails product={product} />);
    expect(screen.queryByTestId("packaging-note")).toBeNull();
  });
});
