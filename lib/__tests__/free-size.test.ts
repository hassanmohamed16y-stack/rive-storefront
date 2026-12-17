import { describe, expect, it } from "vitest";
import { mapProductVariant } from "@/lib/api";

describe("free size", () => {
  const raw = (size: string | null) => ({ id: "v", sku: "S", color: "#000", size, price: "100", stock: 3 });

  it("shows FREE_SIZE as one size (no size buttons)", () => {
    expect(mapProductVariant(raw("FREE_SIZE")).size).toBeNull();
  });

  it("keeps real sizes, including XXL", () => {
    expect(mapProductVariant(raw("XXL")).size).toBe("XXL");
    expect(mapProductVariant(raw("M")).size).toBe("M");
  });
});
