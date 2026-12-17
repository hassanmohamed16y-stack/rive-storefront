import { describe, expect, it } from "vitest";
import { addCents, decimalToCents, discountPercent, formatEGP, multiplyCents } from "../money";

describe("decimalToCents", () => {
  it("converts a decimal string with two fraction digits", () => {
    expect(decimalToCents("199.99")).toBe(19999);
  });

  it("converts a decimal string with one fraction digit", () => {
    expect(decimalToCents("10.5")).toBe(1050);
  });

  it("converts a whole-number string", () => {
    expect(decimalToCents("250")).toBe(25000);
  });

  it("converts zero", () => {
    expect(decimalToCents("0")).toBe(0);
  });

  it("avoids floating point errors", () => {
    expect(decimalToCents("0.29")).toBe(29);
    expect(decimalToCents("1.1")).toBe(110);
  });

  it.each(["", "   ", "abc", "-5", "1.234", "1,5", "1.2.3", "١٢"])(
    "throws a clear error for invalid value %j",
    (value) => {
      expect(() => decimalToCents(value)).toThrow(/Invalid price/);
    },
  );
});

describe("addCents", () => {
  it("sums integer amounts", () => {
    expect(addCents(100, 250, 50)).toBe(400);
  });

  it("returns 0 for no arguments", () => {
    expect(addCents()).toBe(0);
  });

  it("throws on non-integer amounts", () => {
    expect(() => addCents(100, 1.5)).toThrow(/Invalid amount/);
  });

  it("throws on negative amounts", () => {
    expect(() => addCents(-1)).toThrow(/Invalid amount/);
  });
});

describe("multiplyCents", () => {
  it("multiplies an amount by a quantity", () => {
    expect(multiplyCents(19999, 3)).toBe(59997);
  });

  it("throws on non-integer quantity", () => {
    expect(() => multiplyCents(100, 1.5)).toThrow(/Invalid quantity/);
  });

  it("throws on negative amount", () => {
    expect(() => multiplyCents(-100, 2)).toThrow(/Invalid amount/);
  });
});

describe("formatEGP", () => {
  it("formats piasters as Egyptian pounds with Arabic numerals", () => {
    const formatted = formatEGP(19999);
    expect(formatted).toContain("١٩٩");
    expect(formatted).toContain("٩٩");
    expect(formatted).toMatch(/ج\.م/);
  });

  it("formats zero", () => {
    expect(formatEGP(0)).toContain("٠");
  });

  it("throws on non-integer amounts", () => {
    expect(() => formatEGP(10.5)).toThrow(/Invalid amount/);
  });

  it("throws on negative amounts", () => {
    expect(() => formatEGP(-100)).toThrow(/Invalid amount/);
  });
});

describe("discountPercent", () => {
  it("computes the discount percentage", () => {
    expect(discountPercent("75.00", "100.00")).toBe(25);
  });

  it("rounds to the nearest integer", () => {
    expect(discountPercent("66.67", "100.00")).toBe(33);
  });

  it("returns null when compareAtPrice is missing", () => {
    expect(discountPercent("75.00", null)).toBeNull();
    expect(discountPercent("75.00", undefined)).toBeNull();
  });

  it("returns null when compareAtPrice is not higher than price", () => {
    expect(discountPercent("100.00", "100.00")).toBeNull();
    expect(discountPercent("100.00", "80.00")).toBeNull();
  });

  it("throws on invalid price strings", () => {
    expect(() => discountPercent("abc", "100.00")).toThrow(/Invalid price/);
    expect(() => discountPercent("75.00", "abc")).toThrow(/Invalid price/);
  });
});
