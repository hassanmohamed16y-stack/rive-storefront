"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/pixel";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ShoppingBag, Check, Banknote } from "lucide-react";
import type { Product, ProductVariant } from "@/lib/types";
import { COPY } from "@/lib/copy";
import { decimalToCents, discountPercent, formatEGP } from "@/lib/money";
import { useCart } from "@/components/cart-context";
import { buildWhatsappUrl } from "@/lib/whatsapp";
import { StoreImage } from "@/components/store-image";
import { VariantSelector, areAllSizesNull, getUniqueColorHexes, getUniqueSizes } from "@/components/variant-selector";

interface ProductDetailsProps {
  product: Product;
  whatsappNumber?: string | null;
  /** Show "cash on delivery" in the reassurance list only when the store offers it. */
  codEnabled?: boolean;
  /** The owner wrote a size guide page. */
  sizeGuideAvailable?: boolean;
  /** One discreet-packaging line from the owner's page `discreet-packaging`; hidden when empty. */
  packagingNote?: string | null;
  /** The owner's return-policy / FAQ pages exist; each link shows only then. */
  hasReturnPolicy?: boolean;
  hasFaq?: boolean;
}

export function findMatchingVariant(
  variants: ProductVariant[],
  colorHex: string,
  size: string | null,
): ProductVariant | null {
  // First attempt exact match
  const exact = variants.find((v) => v.colorHex === colorHex && v.size === size);
  if (exact) return exact;

  // Next attempt available variant for this color
  const colorAvailable = variants.find((v) => v.colorHex === colorHex && v.isAvailable && v.stock > 0);
  if (colorAvailable) return colorAvailable;

  // Fallback to any variant for this color
  const anyColor = variants.find((v) => v.colorHex === colorHex);
  if (anyColor) return anyColor;

  return variants[0] ?? null;
}

export function ProductDetails({
  product,
  whatsappNumber,
  codEnabled = false,
  sizeGuideAvailable = false,
  packagingNote = null,
  hasReturnPolicy = false,
  hasFaq = false,
}: ProductDetailsProps) {
  const askUrl = buildWhatsappUrl(whatsappNumber, COPY.productDetails.whatsappMessage(product.name));
  const { add } = useCart();

  useEffect(() => {
    track("ViewContent", {
      content_ids: [product.id],
      content_type: "product",
      content_name: product.name,
      value: decimalToCents(product.price) / 100,
      currency: "EGP",
    });
  }, [product.id, product.name, product.price]);

  // Initial color & size selection
  const uniqueColors = getUniqueColorHexes(product.variants);
  const uniqueSizes = getUniqueSizes(product.variants);
  const allSizesNull = areAllSizesNull(product.variants);

  const initialVariant = product.variants.find((v) => v.isAvailable && v.stock > 0) ?? product.variants[0] ?? null;

  const [selectedColor, setSelectedColor] = useState<string>(initialVariant?.colorHex ?? uniqueColors[0] ?? "");
  const [selectedSize, setSelectedSize] = useState<string | null>(
    allSizesNull ? null : (initialVariant?.size ?? uniqueSizes[0] ?? null),
  );

  const [quantity, setQuantity] = useState<number>(1);
  const [imageIndex, setImageIndex] = useState<number>(0);
  const [showSuccessToast, setShowSuccessToast] = useState<boolean>(false);

  // Derive active variant
  const selectedVariant = findMatchingVariant(product.variants, selectedColor, allSizesNull ? null : selectedSize);

  // Pricing & stock derived state
  const currentPriceDecimal = selectedVariant ? selectedVariant.price : product.price;
  const priceCents = decimalToCents(currentPriceDecimal);
  const discount = discountPercent(currentPriceDecimal, product.compareAtPrice);

  const isAvailable = selectedVariant !== null && selectedVariant.isAvailable && selectedVariant.stock > 0;

  const maxStockAllowed = selectedVariant ? Math.min(selectedVariant.stock, 50) : 1;

  // Gallery images
  const images = product.images;
  const activeImage = images[imageIndex] ?? images[0] ?? null;

  const handleColorChange = (newColorHex: string) => {
    setSelectedColor(newColorHex);
    // Auto-adjust size if current size isn't available for new color
    if (!allSizesNull) {
      const match = product.variants.find(
        (v) => v.colorHex === newColorHex && v.size === selectedSize && v.isAvailable && v.stock > 0,
      );
      if (!match) {
        const firstAvail = product.variants.find((v) => v.colorHex === newColorHex && v.isAvailable && v.stock > 0);
        if (firstAvail && firstAvail.size !== null) {
          setSelectedSize(firstAvail.size);
        }
      }
    }
  };

  const handleAddToCart = () => {
    if (!selectedVariant || !isAvailable) return;

    const clampedQty = Math.min(Math.max(quantity, 1), maxStockAllowed);

    add(
      {
        variantId: selectedVariant.id,
        productId: product.id,
        slug: product.slug,
        name: product.name,
        imageUrl: activeImage?.url ?? "",
        size: allSizesNull ? null : selectedVariant.size,
        colorHex: selectedVariant.colorHex ?? "",
        unitPriceCents: priceCents,
        maxStock: selectedVariant.stock,
      },
      clampedQty,
    );

    setShowSuccessToast(true);
    window.setTimeout(() => setShowSuccessToast(false), 4000);
  };

  const prevImage = () => {
    if (images.length === 0) return;
    setImageIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
  };

  const nextImage = () => {
    if (images.length === 0) return;
    setImageIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
      {/* Toast Success Notification */}
      {showSuccessToast && (
        <div className="fixed top-20 start-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-2xl bg-rive-text text-white px-5 py-3 shadow-xl border border-primary/20 transition-all">
          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-success text-white">
            <Check className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold">{COPY.productDetails.addedSuccess}</span>
          <Link
            href="/cart"
            className="ms-2 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white hover:bg-primary-dark transition-colors"
          >
            {COPY.productDetails.viewCart}
          </Link>
        </div>
      )}

      <nav
        aria-label={COPY.productDetails.breadcrumbLabel}
        className="mb-6 flex flex-wrap items-center gap-2 text-xs text-rive-text-soft"
      >
        <Link href="/" className="hover:text-primary transition-colors">
          {COPY.productDetails.breadcrumbHome}
        </Link>
        {product.category?.name && (
          <>
            <span aria-hidden="true">/</span>
            <Link
              href={`/shop?category=${encodeURIComponent(product.category.slug)}`}
              className="hover:text-primary transition-colors"
            >
              {product.category.name}
            </Link>
          </>
        )}
        <span aria-hidden="true">/</span>
        <span className="text-rive-text font-medium">{product.name}</span>
      </nav>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* 1. GALLERY (Desktop: 7 cols, Mobile: full) */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          {/* Main Image Container */}
          <div className="relative aspect-[4/5] w-full overflow-hidden bg-rive-surface-2">
            {activeImage?.url ? (
              <StoreImage
                src={activeImage.url}
                alt={activeImage.altText || product.name}
                sizes="(max-width: 1024px) 100vw, 55vw"
                priority
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center bg-rive-surface text-rive-text-soft/40 font-medium text-sm">
                لا توجد صورة متوفرة
              </div>
            )}

            {/* Discount Badge */}
            {discount !== null && isAvailable && (
              <span className="absolute top-4 start-4 bg-rive-bg/90 px-2.5 py-1 text-xs font-medium text-rive-ink">
                {COPY.productCard.discountBadge(discount)}
              </span>
            )}

            {/* Gallery Navigation Arrows */}
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={prevImage}
                  aria-label="الصورة السابقة"
                  className="absolute start-3 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-rive-bg/80 text-rive-ink hover:bg-rive-bg transition-colors"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={nextImage}
                  aria-label="الصورة التالية"
                  className="absolute end-3 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-rive-bg/80 text-rive-ink hover:bg-rive-bg transition-colors"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              </>
            )}
          </div>

          {/* Thumbnails */}
          {images.length > 1 && (
            <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none">
              {images.map((img, idx) => (
                <button
                  key={img.url || idx}
                  type="button"
                  onClick={() => setImageIndex(idx)}
                  aria-label={`عرض صورة ${idx + 1}`}
                  aria-pressed={idx === imageIndex}
                  className={`relative aspect-[4/5] w-20 shrink-0 overflow-hidden border transition-all min-h-[44px] ${
                    idx === imageIndex
                      ? "border-rive-ink"
                      : "border-transparent bg-rive-surface opacity-70 hover:opacity-100"
                  }`}
                >
                  {img.url ? (
                    <StoreImage
                      src={img.url}
                      alt={img.altText || product.name}
                      sizes="80px"
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-rive-surface-2" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 2. PRODUCT INFO IN EXACT ORDER (Desktop: 5 cols) */}
        <div className="flex flex-col gap-6 lg:col-span-5">
          {/* Eyebrow / Category */}
          {product.category?.name && <span className="text-xs text-rive-text-soft">{product.category.name}</span>}

          {/* Name & Short Description */}
          <div className="flex flex-col gap-1 -mt-3">
            <h1 className="font-display text-3xl leading-snug text-rive-ink sm:text-4xl">{product.name}</h1>
            {product.shortDescription && (
              <p className="text-sm text-rive-text-soft leading-relaxed mt-1">{product.shortDescription}</p>
            )}
          </div>

          {/* Prices & Discount */}
          <div className="flex items-baseline gap-3">
            <span className="text-xl font-medium text-primary sm:text-2xl">{formatEGP(priceCents)}</span>
            {product.compareAtPrice && discount !== null && (
              <span className="text-base text-rive-text-soft line-through">
                {formatEGP(decimalToCents(product.compareAtPrice))}
              </span>
            )}
          </div>

          {/* Availability Status */}
          <div className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${isAvailable ? "bg-success" : "bg-primary/80"}`} />
            <span className={`text-xs font-bold ${isAvailable ? "text-success" : "text-primary"}`}>
              {isAvailable ? COPY.productDetails.inStock : COPY.productDetails.outOfStock}
            </span>
            {isAvailable && selectedVariant && selectedVariant.stock <= 5 && (
              <span className="text-xs text-primary font-medium ms-2">
                ({COPY.productDetails.lowStock(selectedVariant.stock)})
              </span>
            )}
          </div>

          {/* Color & Size Variant Selector */}
          {product.variants.length > 0 && (
            <VariantSelector
              variants={product.variants}
              selectedColorHex={selectedColor}
              selectedSize={selectedSize}
              onSelectColor={handleColorChange}
              onSelectSize={setSelectedSize}
              sizeGuideAvailable={sizeGuideAvailable}
            />
          )}

          {/* Quantity Selector */}
          {isAvailable && (
            <div className="flex items-center gap-4">
              <span className="text-xs font-bold text-rive-text">{COPY.productDetails.quantityLabel}:</span>
              <div className="flex items-center rounded-xl border border-rive-border bg-rive-surface">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  aria-label="إنقاص الكمية"
                  className="flex h-11 w-11 items-center justify-center text-rive-text hover:text-primary disabled:opacity-30 transition-colors"
                >
                  -
                </button>
                <span className="w-10 text-center text-sm font-bold text-rive-text">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(maxStockAllowed, q + 1))}
                  disabled={quantity >= maxStockAllowed}
                  aria-label="زيادة الكمية"
                  className="flex h-11 w-11 items-center justify-center text-rive-text hover:text-primary disabled:opacity-30 transition-colors"
                >
                  +
                </button>
              </div>
            </div>
          )}

          {/* Add to Cart Button */}
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={!isAvailable}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 bg-rive-ink px-8 py-3.5 text-base font-medium text-white transition-colors hover:bg-primary disabled:cursor-not-allowed disabled:bg-rive-border disabled:text-rive-text-soft/60"
          >
            <ShoppingBag className="h-5 w-5" />
            <span>{isAvailable ? COPY.productDetails.addToCart : COPY.productDetails.outOfStock}</span>
          </button>

          {askUrl && (
            <a
              href={askUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[48px] w-full items-center justify-center border border-rive-ink/30 px-8 py-3 text-sm font-medium text-rive-ink transition-colors hover:border-rive-ink"
            >
              {COPY.productDetails.askWhatsapp}
            </a>
          )}

          {/* Only facts the store settings confirm; policy promises live on the policy pages. */}
          {codEnabled && (
            <p className="flex items-center gap-3 border-y border-rive-gold/30 py-3 text-sm text-rive-ink">
              <Banknote className="h-4 w-4 text-rive-gold" strokeWidth={1.5} />
              <span>{COPY.trust.cod}</span>
            </p>
          )}

          {packagingNote && (
            <p data-testid="packaging-note" className="text-xs text-rive-text-soft">
              {packagingNote}
            </p>
          )}

          {(hasReturnPolicy || hasFaq) && (
            <div className="flex flex-wrap gap-4 text-xs text-rive-text-soft">
              {hasReturnPolicy && (
                <Link href="/pages/return-policy" className="underline hover:text-primary">
                  {COPY.productDetails.policiesLink}
                </Link>
              )}
              {hasFaq && (
                <Link href="/pages/faq" className="underline hover:text-primary">
                  {COPY.productDetails.faqLink}
                </Link>
              )}
            </div>
          )}

          {/* Description */}
          {product.description && (
            <div className="flex flex-col gap-2 pt-6 border-t border-rive-border">
              <h2 className="font-display text-xl text-rive-ink">{COPY.productDetails.descriptionTitle}</h2>
              <p className="whitespace-pre-line text-sm text-rive-text-soft leading-relaxed">{product.description}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
