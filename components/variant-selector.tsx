"use client";

import Link from "next/link";
import type { ProductVariant } from "@/lib/types";
import { COPY } from "@/lib/copy";

export const ONE_SIZE_LABEL = COPY.productDetails.oneSizeLabel;

interface VariantSelectorProps {
  variants: ProductVariant[];
  selectedColorHex: string;
  selectedSize: string | null;
  onSelectColor: (colorHex: string) => void;
  onSelectSize: (size: string | null) => void;
  /** The owner wrote a size guide page (static page `size-guide`). Without one the link would lead to a 404. */
  sizeGuideAvailable?: boolean;
}

/**
 * Returns true if all variants have size === null.
 */
export function areAllSizesNull(variants: ProductVariant[]): boolean {
  return variants.every((v) => v.size === null);
}

/**
 * Get unique color Hexes from variants in order of appearance.
 */
export function getUniqueColorHexes(variants: ProductVariant[]): string[] {
  const colors: string[] = [];
  for (const v of variants) {
    if (v.colorHex && !colors.includes(v.colorHex)) {
      colors.push(v.colorHex);
    }
  }
  return colors;
}

/**
 * Get unique sizes from variants in order of appearance.
 */
export function getUniqueSizes(variants: ProductVariant[]): (string | null)[] {
  const sizes: (string | null)[] = [];
  for (const v of variants) {
    if (!sizes.includes(v.size)) {
      sizes.push(v.size);
    }
  }
  return sizes;
}

export function VariantSelector({
  variants,
  selectedColorHex,
  selectedSize,
  onSelectColor,
  onSelectSize,
  sizeGuideAvailable = false,
}: VariantSelectorProps) {
  const allSizesNull = areAllSizesNull(variants);
  const colors = getUniqueColorHexes(variants);
  const sizes = getUniqueSizes(variants);

  return (
    <div className="flex flex-col gap-5 border-y border-rive-border py-4">
      {/* 1. Color Selection */}
      {colors.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-xs font-bold text-rive-text">{COPY.productDetails.colorLabel}</legend>
          <div className="flex flex-wrap items-center gap-2.5">
            {colors.map((hex) => {
              const isActive = hex === selectedColorHex;
              // Check if color has at least one in-stock variant
              const isColorAvailable = variants.some((v) => v.colorHex === hex && v.isAvailable && v.stock > 0);

              return (
                <button
                  key={hex}
                  type="button"
                  aria-label={`لون ${hex}`}
                  aria-pressed={isActive}
                  onClick={() => onSelectColor(hex)}
                  className={`relative flex h-9 w-9 items-center justify-center rounded-full border-2 transition-transform min-h-[44px] min-w-[44px] ${
                    isActive ? "scale-110 border-primary shadow-xs" : "border-rive-border hover:border-primary/60"
                  } ${!isColorAvailable ? "opacity-50" : ""}`}
                  style={{ backgroundColor: hex }}
                >
                  {isActive && <span className="h-2 w-2 rounded-full bg-white shadow-xs" />}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {/* 2. Size Selection */}
      {allSizesNull ? (
        <div className="flex items-center gap-2 text-xs font-semibold text-rive-text-soft">
          <span>{COPY.productDetails.sizeLabel}:</span>
          <span className="rounded-lg bg-rive-surface-2 border border-rive-border px-3 py-1.5 text-rive-text">
            {ONE_SIZE_LABEL}
          </span>
        </div>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="flex w-full items-center justify-between gap-3 text-xs font-bold text-rive-text">
            <span>{COPY.productDetails.sizeLabel}</span>
            {sizeGuideAvailable ? (
              <Link href="/pages/size-guide" className="font-medium text-rive-text-soft underline hover:text-primary">
                {COPY.productDetails.sizeGuideLink}
              </Link>
            ) : (
              <span data-testid="size-guide-empty" className="font-medium text-rive-text-soft">
                {COPY.productDetails.sizeGuideEmpty}
              </span>
            )}
          </legend>
          <div className="flex flex-wrap items-center gap-2">
            {sizes.map((size) => {
              if (size === null) return null;
              const isActive = size === selectedSize;

              // Check if this size is available for the selected color
              const matchingVariant = variants.find(
                (v) => v.colorHex === selectedColorHex && v.size === size && v.isAvailable && v.stock > 0,
              );
              const isAvailable = Boolean(matchingVariant);

              return (
                <button
                  key={size}
                  type="button"
                  aria-pressed={isActive}
                  disabled={!isAvailable}
                  aria-label={isAvailable ? undefined : `${size} - ${COPY.productDetails.sizeUnavailable}`}
                  onClick={() => onSelectSize(size)}
                  className={`relative flex min-h-[44px] min-w-[44px] flex-col items-center justify-center rounded-xl border px-4 py-2 text-xs font-bold transition-all ${
                    isActive
                      ? "border-primary bg-primary text-white"
                      : isAvailable
                        ? "border-rive-border bg-rive-surface text-rive-text hover:border-primary"
                        : "border-rive-border/50 bg-rive-surface-2/50 text-rive-text-soft/40 cursor-not-allowed"
                  }`}
                >
                  <span className={isAvailable ? undefined : "line-through"}>{size}</span>
                  {!isAvailable && (
                    <span data-testid="size-unavailable" className="text-[10px] font-medium leading-tight">
                      {COPY.productDetails.sizeUnavailable}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
    </div>
  );
}
