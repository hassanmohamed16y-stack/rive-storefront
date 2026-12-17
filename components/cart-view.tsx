"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShoppingBag, Trash2, X } from "lucide-react";
import { MAX_QUANTITY, meetsMinimum, shippingProgress } from "@/lib/cart";
import { validateCoupon } from "@/lib/api";
import { loadStoredCoupon, saveStoredCoupon } from "@/lib/coupon-storage";
import { formatEGP } from "@/lib/money";
import { COPY } from "@/lib/copy";
import { useCart } from "@/components/cart-context";
import { StoreImage } from "@/components/store-image";
import { ONE_SIZE_LABEL } from "@/components/variant-selector";

interface CartViewProps {
  /** Piasters. Null means free shipping threshold is not configured / not applicable. */
  freeShippingThresholdCents: number | null;
  /** Piasters. */
  minimumOrderAmountCents: number;
  /** Callback to close drawer if rendered inside a drawer. */
  onClose?: () => void;
  /** Whether this view is inside the slide-in drawer. */
  isDrawer?: boolean;
  /** Piasters: the cheapest shipping zone, for the "from" line. Null = unknown (the line says it is worked out at checkout). */
  shippingFromCents?: number | null;
  /** The owner published the page `return-policy`; without it no link is shown. */
  returnPolicyAvailable?: boolean;
}

export function CartView({
  freeShippingThresholdCents,
  minimumOrderAmountCents,
  onClose,
  isDrawer = false,
  shippingFromCents = null,
  returnPolicyAvailable = false,
}: CartViewProps) {
  const { cart, ready, count, subtotal, updateQuantity, remove } = useCart();
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState("");
  const [discountCents, setDiscountCents] = useState(0);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);

  async function checkCoupon(code: string, subtotalCents: number) {
    setApplyingCoupon(true);
    setCouponError(null);
    try {
      const result = await validateCoupon(code, subtotalCents / 100);
      if (!result.valid) {
        setAppliedCoupon("");
        setDiscountCents(0);
        saveStoredCoupon("");
        setCouponError(COPY.cartDrawer.couponInvalid);
        return;
      }
      setAppliedCoupon(code);
      setCouponInput("");
      setDiscountCents(Math.min(Math.round(result.discountAmount * 100), subtotalCents));
      saveStoredCoupon(code);
    } catch {
      setAppliedCoupon("");
      setDiscountCents(0);
      setCouponError(COPY.cartDrawer.couponFailed);
    } finally {
      setApplyingCoupon(false);
    }
  }

  // A code typed earlier in this tab is checked again (the amount depends on the cart as it is now).
  const subtotalForCoupon = ready ? subtotal : 0;
  useEffect(() => {
    if (isDrawer || !ready || subtotalForCoupon <= 0) return;
    const code = appliedCoupon || loadStoredCoupon();
    // Started from a resolved promise: the check sets state, and an effect must not do that synchronously.
    if (code) void Promise.resolve().then(() => checkCoupon(code, subtotalForCoupon));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, subtotalForCoupon, isDrawer]);

  function removeCoupon() {
    setAppliedCoupon("");
    setDiscountCents(0);
    setCouponError(null);
    saveStoredCoupon("");
  }

  if (!ready) {
    return (
      // P5 (5.2): same layout as the empty-cart message below, block for block, so nothing (and not the footer) moves when the saved cart is
      // read on the client (CLS 0.19 -> ~0). A cart with items is taller than this and only pushes the footer further down.
      <div className="flex flex-col items-center justify-center gap-4 px-4 py-16" aria-busy="true">
        <div className="h-16 w-16 animate-pulse rounded-full bg-rive-surface-2" />
        <div className="flex flex-col items-center gap-1">
          <div className="h-7 w-28 animate-pulse rounded bg-rive-surface-2" />
          <div className="h-5 w-56 animate-pulse rounded bg-rive-surface-2" />
        </div>
        <div className="mt-2 h-11 w-40 animate-pulse rounded-xl bg-rive-surface-2" />
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-16 text-center px-4">
        {isDrawer && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق السلة"
            className="absolute end-4 top-4 flex h-11 w-11 items-center justify-center rounded-lg text-rive-text-soft hover:bg-rive-surface-2 hover:text-rive-text transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        )}
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-rive-surface-2 text-primary">
          <ShoppingBag className="h-8 w-8" />
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-lg font-bold text-rive-text">سلتك فارغة</p>
          <p className="text-sm text-rive-text-soft">{COPY.cartDrawer.emptySubtitle}</p>
        </div>
        <Link
          href="/shop"
          onClick={onClose}
          className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-primary-dark"
        >
          {COPY.cartDrawer.continueShopping}
        </Link>
      </div>
    );
  }

  const showFreeShipping = freeShippingThresholdCents !== null && freeShippingThresholdCents > 0;
  const progress = showFreeShipping ? shippingProgress(subtotal, freeShippingThresholdCents) : null;
  const belowMinimum = !meetsMinimum(subtotal, minimumOrderAmountCents);

  const hasOverstock = cart.items.some((item) => item.quantity > Math.min(Math.max(item.maxStock, 1), MAX_QUANTITY));
  const hasUnavailable = cart.items.some((item) => item.maxStock <= 0);

  return (
    <div className="flex flex-col gap-5">
      {/* Drawer Header (if rendered in drawer) */}
      {isDrawer && (
        <div className="flex items-center justify-between border-b border-rive-border pb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-rive-text">{COPY.cartDrawer.title}</h2>
            <span className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-primary/10 px-2 text-xs font-bold text-primary">
              {count}
            </span>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق السلة"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-rive-text-soft hover:bg-rive-surface-2 hover:text-rive-text transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      )}

      {/* Free Shipping Progress Bar */}
      {showFreeShipping && progress && (
        <div className="flex flex-col gap-2 rounded-xl border border-rive-border bg-rive-surface p-4">
          <p className="text-xs font-semibold text-rive-text">
            {progress.reached
              ? COPY.cartDrawer.freeShippingAchieved
              : COPY.cartDrawer.freeShippingRemaining(formatEGP(progress.remainingCents))}
          </p>
          <div
            role="progressbar"
            aria-valuenow={progress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 w-full overflow-hidden rounded-full bg-rive-surface-2"
          >
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Minimum Order Warning */}
      {belowMinimum && (
        <div
          role="alert"
          className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-primary font-medium"
        >
          {COPY.cartDrawer.minOrderWarning(formatEGP(minimumOrderAmountCents))}
        </div>
      )}

      {/* Overstock Warning */}
      {hasOverstock && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-800"
        >
          {COPY.cartDrawer.outOfStockWarning}
        </div>
      )}

      {/* Unavailable Items Warning */}
      {hasUnavailable && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
          {COPY.cartDrawer.unavailableWarning}
        </div>
      )}

      {/* Cart Items List */}
      <ul className="flex flex-col gap-3">
        {cart.items.map((item) => {
          const maxStock = Math.min(Math.max(item.maxStock, 1), MAX_QUANTITY);
          const itemTotalCents = item.unitPriceCents * item.quantity;

          return (
            <li
              key={item.variantId}
              className="flex gap-3 rounded-xl border border-rive-border bg-rive-surface p-3 transition-colors hover:border-primary/30"
            >
              <Link
                href={`/product/${encodeURIComponent(item.slug)}`}
                onClick={onClose}
                className="relative block h-24 w-20 shrink-0 overflow-hidden rounded-lg bg-rive-surface-2"
              >
                {item.imageUrl ? (
                  <StoreImage
                    src={item.imageUrl}
                    alt={item.name}
                    sizes="80px"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs text-rive-text-soft">RIVÉ</div>
                )}
              </Link>

              <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/product/${encodeURIComponent(item.slug)}`}
                    onClick={onClose}
                    className="line-clamp-2 text-xs font-bold text-rive-text hover:text-primary transition-colors"
                  >
                    {item.name}
                  </Link>
                  <button
                    type="button"
                    aria-label={`حذف ${item.name}`}
                    onClick={() => remove(item.variantId)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-rive-text-soft hover:bg-rive-surface-2 hover:text-red-700 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs text-rive-text-soft">
                  <span>المقاس: {item.size ?? ONE_SIZE_LABEL}</span>
                  {/* A variant created without a colour has no swatch to show. */}
                  {item.colorHex ? (
                    <>
                      <span className="text-rive-border">•</span>
                      <div className="flex items-center gap-1">
                        <span>اللون:</span>
                        <span
                          role="img"
                          aria-label={`اللون ${item.colorHex}`}
                          className="inline-block h-3.5 w-3.5 rounded-full border border-rive-border shrink-0"
                          style={{ backgroundColor: item.colorHex }}
                        />
                      </div>
                    </>
                  ) : null}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {/* Quantity Counter (Touch targets >= 44px) */}
                  <div className="flex items-center rounded-lg border border-rive-border bg-rive-bg">
                    <button
                      type="button"
                      aria-label="تقليل الكمية"
                      disabled={item.quantity <= 1}
                      onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                      className="flex h-11 w-11 items-center justify-center text-sm font-bold text-rive-text hover:bg-rive-surface-2 disabled:opacity-30 transition-colors rounded-r-lg"
                    >
                      −
                    </button>
                    <span
                      data-testid={`quantity-${item.variantId}`}
                      className="min-w-[28px] text-center text-xs font-bold text-rive-text"
                    >
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label="زيادة الكمية"
                      disabled={item.quantity >= maxStock}
                      onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                      className="flex h-11 w-11 items-center justify-center text-sm font-bold text-rive-text hover:bg-rive-surface-2 disabled:opacity-30 transition-colors rounded-l-lg"
                    >
                      +
                    </button>
                  </div>

                  {/* Price */}
                  <div className="text-left">
                    <p className="text-xs font-bold text-primary">{formatEGP(itemTotalCents)}</p>
                    {item.quantity > 1 && (
                      <p className="text-[10px] text-rive-text-soft">{formatEGP(item.unitPriceCents)} / قطعة</p>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Cart Summary & Checkout Action */}
      <div className="mt-auto flex flex-col gap-3 rounded-xl border border-rive-border bg-rive-surface p-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-rive-text">المجموع الفرعي</span>
          <span data-testid="cart-subtotal" className="text-base font-bold text-primary">
            {formatEGP(subtotal)}
          </span>
        </div>

        {isDrawer ? (
          <p className="text-xs text-rive-text-soft">{COPY.cartDrawer.shippingNote}</p>
        ) : (
          <>
            {/* Coupon */}
            <div className="flex flex-col gap-2 border-t border-rive-border pt-3">
              <label htmlFor="cart-coupon" className="text-xs font-bold text-rive-text">
                {COPY.checkoutPage.couponSectionTitle}
              </label>
              <div className="flex gap-2">
                <input
                  id="cart-coupon"
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  autoCapitalize="characters"
                  autoComplete="off"
                  placeholder={COPY.cartDrawer.couponPlaceholder}
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-rive-border bg-rive-surface px-3.5 text-sm text-rive-text outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                />
                <button
                  type="button"
                  onClick={() => void checkCoupon(couponInput.trim(), subtotal)}
                  disabled={applyingCoupon || !couponInput.trim()}
                  className="min-h-[44px] rounded-xl border border-primary px-4 text-sm font-bold text-primary transition-colors hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {applyingCoupon ? COPY.checkoutPage.applyingCoupon : COPY.checkoutPage.applyCoupon}
                </button>
              </div>
              {couponError && (
                <p role="alert" data-testid="cart-coupon-error" className="text-xs font-medium text-red-700">
                  {couponError}
                </p>
              )}
              {appliedCoupon && (
                <p
                  data-testid="cart-coupon-applied"
                  className="flex items-center justify-between gap-2 text-xs text-primary"
                >
                  <span>{COPY.checkoutPage.appliedCoupon(appliedCoupon, formatEGP(discountCents))}</span>
                  <button type="button" onClick={removeCoupon} className="min-h-[44px] px-2 font-bold underline">
                    {COPY.checkoutPage.removeCoupon}
                  </button>
                </p>
              )}
            </div>

            {/* Shipping and total, before the next step */}
            <dl className="flex flex-col gap-2 border-t border-rive-border pt-3 text-xs">
              {discountCents > 0 && (
                <div className="flex items-center justify-between text-primary">
                  <dt>{COPY.cartDrawer.discountLabel}</dt>
                  <dd data-testid="cart-discount" className="font-bold">
                    −{formatEGP(discountCents)}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between">
                <dt className="text-rive-text-soft">{COPY.cartDrawer.shippingLabel}</dt>
                <dd data-testid="cart-shipping" className="font-bold">
                  {showFreeShipping && subtotal - discountCents >= freeShippingThresholdCents
                    ? COPY.cartDrawer.shippingFree
                    : shippingFromCents !== null
                      ? COPY.cartDrawer.shippingFrom(formatEGP(shippingFromCents))
                      : COPY.cartDrawer.shippingNote}
                </dd>
              </div>
              <div className="flex items-center justify-between text-sm font-bold text-primary">
                <dt>{COPY.cartDrawer.totalBeforeShipping}</dt>
                <dd data-testid="cart-total">{formatEGP(Math.max(subtotal - discountCents, 0))}</dd>
              </div>
            </dl>

            {returnPolicyAvailable && (
              <Link
                href="/pages/return-policy"
                data-testid="cart-return-policy"
                className="text-xs text-rive-text-soft underline hover:text-primary"
              >
                {COPY.productDetails.policiesLink}
              </Link>
            )}
          </>
        )}

        {belowMinimum ? (
          <button
            type="button"
            disabled
            className="flex min-h-[44px] w-full cursor-not-allowed items-center justify-center rounded-xl bg-primary/40 px-6 py-3 text-sm font-bold text-white"
          >
            {COPY.cartDrawer.checkoutButton}
          </button>
        ) : (
          <Link
            href="/checkout"
            onClick={onClose}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-primary px-6 py-3 text-center text-sm font-bold text-white transition-colors hover:bg-primary-dark"
          >
            {COPY.cartDrawer.checkoutButton}
          </Link>
        )}
      </div>
    </div>
  );
}
