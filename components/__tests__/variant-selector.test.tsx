// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ProductVariant } from "@/lib/types";
import { VariantSelector, areAllSizesNull, getUniqueColorHexes, getUniqueSizes } from "@/components/variant-selector";

afterEach(cleanup);

const variants: ProductVariant[] = [
  {
    id: "v-s-black",
    sku: "SKU1",
    colorHex: "#000000",
    size: "S",
    price: "199.99",
    stock: 5,
    isAvailable: true,
  },
  {
    id: "v-s-red",
    sku: "SKU2",
    colorHex: "#ff0000",
    size: "S",
    price: "199.99",
    stock: 3,
    isAvailable: true,
  },
  {
    id: "v-m-black",
    sku: "SKU3",
    colorHex: "#000000",
    size: "M",
    price: "209.99",
    stock: 2,
    isAvailable: true,
  },
];

describe("VariantSelector helpers", () => {
  it("extracts unique color hexes and sizes", () => {
    expect(getUniqueColorHexes(variants)).toEqual(["#000000", "#ff0000"]);
    expect(getUniqueSizes(variants)).toEqual(["S", "M"]);
  });

  it("checks if all sizes are null", () => {
    expect(areAllSizesNull(variants)).toBe(false);
    expect(
      areAllSizesNull([
        {
          id: "v1",
          sku: "S1",
          colorHex: "#000000",
          size: null,
          price: "100",
          stock: 5,
          isAvailable: true,
        },
      ]),
    ).toBe(true);
  });
});

describe("VariantSelector component", () => {
  it("renders size options and marks the selected size", () => {
    render(
      <VariantSelector
        variants={variants}
        selectedColorHex="#000000"
        selectedSize="S"
        onSelectColor={() => {}}
        onSelectSize={() => {}}
      />,
    );
    const sizeS = screen.getByRole("button", { name: "S" });
    const sizeM = screen.getByRole("button", { name: "M" });
    expect(sizeS.getAttribute("aria-pressed")).toBe("true");
    expect(sizeM.getAttribute("aria-pressed")).toBe("false");
  });

  it("calls onSelectSize when a size button is clicked", () => {
    const onSelectSize = vi.fn();
    render(
      <VariantSelector
        variants={variants}
        selectedColorHex="#000000"
        selectedSize="S"
        onSelectColor={() => {}}
        onSelectSize={onSelectSize}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "M" }));
    expect(onSelectSize).toHaveBeenCalledWith("M");
  });

  it("calls onSelectColor when a color button is clicked", () => {
    const onSelectColor = vi.fn();
    render(
      <VariantSelector
        variants={variants}
        selectedColorHex="#000000"
        selectedSize="S"
        onSelectColor={onSelectColor}
        onSelectSize={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "لون #ff0000" }));
    expect(onSelectColor).toHaveBeenCalledWith("#ff0000");
  });

  it("shows size=null variants as مقاس واحد", () => {
    const oneSize: ProductVariant[] = [
      {
        id: "v-one",
        sku: "SKU4",
        colorHex: "#ffffff",
        size: null,
        price: "99.99",
        stock: 1,
        isAvailable: true,
      },
    ];
    render(
      <VariantSelector
        variants={oneSize}
        selectedColorHex="#ffffff"
        selectedSize={null}
        onSelectColor={() => {}}
        onSelectSize={() => {}}
      />,
    );
    expect(screen.getByText("مقاس واحد")).toBeDefined();
  });
});

describe("size guide link", () => {
  it("sits next to the sizes and opens the size guide page", () => {
    render(
      <VariantSelector
        variants={variants}
        selectedColorHex="#000000"
        selectedSize="S"
        onSelectColor={() => {}}
        onSelectSize={() => {}}
        sizeGuideAvailable
      />,
    );
    expect(screen.getByText("دليل المقاسات").closest("a")?.getAttribute("href")).toBe("/pages/size-guide");
  });

  it("without a size guide page there is no dead link, only a clear empty state", () => {
    render(
      <VariantSelector
        variants={variants}
        selectedColorHex="#000000"
        selectedSize="S"
        onSelectColor={() => {}}
        onSelectSize={() => {}}
      />,
    );
    expect(screen.queryByText("دليل المقاسات")).toBeNull();
    expect(screen.getByTestId("size-guide-empty").textContent).toBe("جدول المقاسات غير متوفر حاليًا");
  });

  it("an unavailable size is dimmed, disabled AND labelled; clicking it does nothing", () => {
    const onSelectSize = vi.fn();
    const soldOut: ProductVariant[] = [...variants, { ...variants[2], id: "v-l", sku: "SKU4", size: "L", stock: 0 }];
    render(
      <VariantSelector
        variants={soldOut}
        selectedColorHex="#000000"
        selectedSize="S"
        onSelectColor={() => {}}
        onSelectSize={onSelectSize}
      />,
    );
    const l = screen.getByRole("button", { name: "L - غير متاح" }) as HTMLButtonElement;
    expect(l.disabled).toBe(true);
    expect(l.className).toContain("cursor-not-allowed");
    expect(screen.getByTestId("size-unavailable").textContent).toBe("غير متاح");
    fireEvent.click(l);
    expect(onSelectSize).not.toHaveBeenCalled();
    // available sizes carry no such label
    expect(screen.getAllByTestId("size-unavailable")).toHaveLength(1);
  });
});
