// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const push = vi.fn();
const openCart = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push }),
}));

vi.mock("@/components/cart-context", () => ({
  useCart: () => ({ count: 2, openCart }),
}));

import { chooseHeroVideo } from "@/components/hero";
import { BottomNav } from "@/components/bottom-nav";
import { ProductCard } from "@/components/product-card";
import type { Product } from "@/lib/types";

afterEach(() => {
  cleanup();
  push.mockClear();
  openCart.mockClear();
});

describe("chooseHeroVideo", () => {
  const both = { videoUrl: "https://v/wide.mp4", mobileVideoUrl: "https://v/tall.mp4" };
  const env = { isNarrow: false, reducedMotion: false, saveData: false };

  it("gives phones the portrait cut and wide screens the landscape one", () => {
    expect(chooseHeroVideo(both, { ...env, isNarrow: true })).toBe("https://v/tall.mp4");
    expect(chooseHeroVideo(both, env)).toBe("https://v/wide.mp4");
  });

  it("falls back to whichever video exists", () => {
    expect(chooseHeroVideo({ videoUrl: "https://v/wide.mp4" }, { ...env, isNarrow: true })).toBe("https://v/wide.mp4");
    expect(chooseHeroVideo({ mobileVideoUrl: "https://v/tall.mp4" }, env)).toBe("https://v/tall.mp4");
  });

  it("keeps the still image when there is no video, data saver is on, or motion is reduced", () => {
    expect(chooseHeroVideo({}, env)).toBeNull();
    expect(chooseHeroVideo(both, { ...env, saveData: true })).toBeNull();
    expect(chooseHeroVideo(both, { ...env, reducedMotion: true })).toBeNull();
  });
});

describe("BottomNav", () => {
  it("searches from the bottom bar and opens the bag", () => {
    render(<BottomNav />);
    fireEvent.click(screen.getByRole("button", { name: /البحث/ }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: " روب " } });
    fireEvent.submit(screen.getByRole("search"));
    expect(push).toHaveBeenCalledWith(`/shop?search=${encodeURIComponent("روب")}`);

    fireEvent.click(screen.getByRole("button", { name: /السلة/ }));
    expect(openCart).toHaveBeenCalled();
    expect(screen.getByTestId("bottom-nav-cart-count").textContent).toBe("2");
  });
});

describe("ProductCard", () => {
  const product: Product = {
    id: "p1",
    name: "روب ساتان",
    slug: "robe",
    price: "850",
    compareAtPrice: "990",
    shortDescription: "",
    description: "",
    category: { id: "c", name: "ملابس بيت", slug: "homewear" } as Product["category"],
    images: [{ url: "https://res.example/1.jpg", altText: "روب", isPrimary: true }] as Product["images"],
    variants: [{ id: "v", sku: "s", colorHex: "#000000", size: "M", price: "850", stock: 3, isAvailable: true }],
  };

  it("shows only the name, price and discount, not the category", () => {
    render(<ProductCard product={product} />);
    expect(screen.getByText("روب ساتان")).toBeTruthy();
    expect(screen.queryByText("ملابس بيت")).toBeNull();
    expect(screen.getByText(/خصم/)).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/product/robe");
  });
});
