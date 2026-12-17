"use client";

import Link from "next/link";
import type { Product } from "@/lib/types";
import { COPY } from "@/lib/copy";
import { discountPercent, formatEGP, decimalToCents } from "@/lib/money";
import { StoreImage } from "@/components/store-image";

interface ProductCardProps {
  product: Product;
  /** Heading level of the product name. Use 2 when the grid sits directly under the page's h1 (no section heading in between), so the outline never skips a level. */
  headingLevel?: 2 | 3;
}

/**
 * The photo is the card: no frame or background, just the name and price under it.
 * On screens with a mouse, the second photo shows on hover.
 */
export function ProductCard({ product, headingLevel = 3 }: ProductCardProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const primaryImage = product.images.find((img) => img.isPrimary) || product.images[0];
  const secondaryImage =
    product.images.length > 1 ? product.images.find((img) => img !== primaryImage) || product.images[1] : null;

  const isAvailable = product.variants.length > 0 && product.variants.some((v) => v.isAvailable && v.stock > 0);

  const discount = discountPercent(product.price, product.compareAtPrice);

  const priceCents = decimalToCents(product.price);
  const compareAtCents = product.compareAtPrice ? decimalToCents(product.compareAtPrice) : null;

  return (
    <Link href={`/product/${encodeURIComponent(product.slug)}`} className="group flex flex-col gap-3">
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-rive-surface-2">
        {primaryImage && (
          <StoreImage
            src={primaryImage.url}
            alt={primaryImage.altText || product.name}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
              secondaryImage ? "[@media(hover:hover)]:group-hover:opacity-0" : ""
            } ${isAvailable ? "" : "opacity-70"}`}
          />
        )}
        {secondaryImage && (
          <StoreImage
            src={secondaryImage.url}
            alt=""
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-500 [@media(hover:hover)]:group-hover:opacity-100"
          />
        )}

        {(!isAvailable || discount) && (
          <span className="absolute top-3 right-3 z-10 bg-rive-bg/90 px-2 py-1 text-[11px] font-medium text-rive-ink">
            {!isAvailable ? COPY.productCard.outOfStock : COPY.productCard.discountBadge(discount as number)}
          </span>
        )}
      </div>

      <div className="flex flex-col gap-1 px-0.5">
        <Heading className="line-clamp-1 text-sm text-rive-ink">{product.name}</Heading>
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-medium text-primary">{formatEGP(priceCents)}</span>
          {compareAtCents && compareAtCents > priceCents && (
            <span className="text-xs text-rive-text-soft line-through">{formatEGP(compareAtCents)}</span>
          )}
        </div>
      </div>
    </Link>
  );
}
