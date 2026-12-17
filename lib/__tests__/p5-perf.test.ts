import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

/** P5 (5.2): guards for the first-load changes (measured in the P5 report). Source-level on purpose: they fail when someone undoes them. */
describe("P5 first-load guards", () => {
  it("only the critical fonts are preloaded (the headline font is not) and the headline font has no Latin subset", () => {
    const layout = readFileSync("app/layout.tsx", "utf8");
    const amiri = layout.slice(layout.indexOf("const amiri"), layout.indexOf("export const metadata"));
    expect(amiri).toContain("preload: false");
    expect(amiri).not.toContain('"latin"');
    const tajawal = layout.slice(layout.indexOf("const tajawal"), layout.indexOf("const cinzel"));
    expect(tajawal).not.toContain("preload: false");
  });

  it("the hero picture (the LCP element) is high priority", () => {
    expect(readFileSync("components/hero.tsx", "utf8")).toContain('fetchPriority="high"');
  });

  it("the cart and checkout loading placeholders have the footprint of the empty-cart message (no footer jump)", () => {
    const cart = readFileSync("components/cart-view.tsx", "utf8");
    const loading = cart.slice(cart.indexOf("if (!ready)"), cart.indexOf("if (cart.items.length === 0)"));
    expect(loading).toContain("h-16 w-16");
    expect(loading).toContain("py-16");
    const checkout = readFileSync("components/checkout-form.tsx", "utf8");
    const co = checkout.slice(checkout.indexOf("if (!ready)"), checkout.indexOf("if (cart.items.length === 0)"));
    expect(co).toContain("py-16");
    expect(co).not.toContain("h-64");
  });
});
