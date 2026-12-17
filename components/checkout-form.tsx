"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { track } from "@/lib/pixel";
import { readConsent } from "@/lib/consent";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck, Truck, RotateCcw, ChevronDown, ChevronUp, Banknote, CreditCard, Smartphone } from "lucide-react";
import { ApiError, createCheckoutSession, createOrder, validateCoupon } from "@/lib/api";
import { isUtmSendingEnabled, loadUtm } from "@/lib/utm";
import { MESSAGES, pickMessage } from "@/lib/messages";
import { SecureRandomUnavailableError } from "@/lib/secure-id";
import { loadStoredCoupon, saveStoredCoupon } from "@/lib/coupon-storage";
import {
  buildOrderBody,
  CARD_PAYMENT_UNAVAILABLE,
  checkoutErrorMessage,
  codAvailability,
  fingerprintOrder,
  defaultPaymentMethod,
  estimateTotals,
  isValidCustomerName,
  isValidEgyptianPhone,
  isValidEmail,
  NOTES_MAX_LENGTH,
  type PaymentOptions,
} from "@/lib/checkout";
import { clearIdempotencyKey, getOrCreateIdempotencyKey } from "@/lib/orders-storage";
import { decimalToCents, formatEGP } from "@/lib/money";
import { COPY } from "@/lib/copy";
import { useCart } from "@/components/cart-context";
import type { PaymentMethod, ShippingZone } from "@/lib/types";

interface CheckoutFormProps {
  zones: ShippingZone[];
  codEnabled: boolean;
  /** Piasters. */
  codFeeCents: number;
  /** Piasters, null = no limit. */
  codMaxAmountCents: number | null;
  /** Piasters, null = no threshold. */
  freeShippingThresholdCents: number | null;
  /** Piasters. */
  minimumOrderAmountCents: number;
  /** Card / InstaPay / Vodafone Cash switches from the store settings. */
  paymentOptions?: PaymentOptions;
}

const inputClass =
  "w-full rounded-xl border border-rive-border bg-rive-surface px-3.5 py-2.5 text-sm text-rive-text outline-none focus:border-primary focus:ring-1 focus:ring-primary min-h-[44px] transition-colors";
const labelClass = "text-xs font-bold text-rive-text mb-1 block";

interface SummaryContentProps {
  cartItemsCount: number;
  totals: ReturnType<typeof estimateTotals>;
  zone: ShippingZone | null;
}

function OrderSummaryContent({ cartItemsCount, totals, zone }: SummaryContentProps) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-rive-text">{COPY.checkoutPage.orderSummaryTitle}</h2>
        <span className="text-xs text-rive-text-soft">({cartItemsCount} قطع)</span>
      </div>
      <p className="text-[11px] text-rive-text-soft">
        الأسعار أدناه للعرض فقط — الإجمالي النهائي يُحسب عند تأكيد الطلب.
      </p>
      <dl className="flex flex-col gap-2 border-t border-rive-border pt-3 text-xs text-rive-text">
        <div className="flex items-center justify-between">
          <dt className="text-rive-text-soft">المجموع الفرعي</dt>
          <dd data-testid="summary-subtotal" className="font-bold">
            {formatEGP(totals.subtotal)}
          </dd>
        </div>
        {totals.discount > 0 && (
          <div className="flex items-center justify-between text-primary">
            <dt>الخصم</dt>
            <dd data-testid="summary-discount" className="font-bold">
              −{formatEGP(totals.discount)}
            </dd>
          </div>
        )}
        <div className="flex items-center justify-between">
          <dt className="text-rive-text-soft">الشحن</dt>
          <dd data-testid="summary-shipping" className="font-bold">
            {zone === null ? "اختاري المدينة" : totals.shippingFee === 0 ? "مجاني" : formatEGP(totals.shippingFee)}
          </dd>
        </div>
        {totals.codFee > 0 && (
          <div className="flex items-center justify-between">
            <dt className="text-rive-text-soft">رسوم الدفع عند الاستلام</dt>
            <dd data-testid="summary-cod-fee" className="font-bold">
              {formatEGP(totals.codFee)}
            </dd>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-rive-border pt-3 text-sm font-bold text-primary">
          <dt>الإجمالي</dt>
          <dd data-testid="summary-total">{formatEGP(totals.total)}</dd>
        </div>
      </dl>
    </div>
  );
}

export function CheckoutForm({
  zones,
  codEnabled,
  codFeeCents,
  codMaxAmountCents,
  freeShippingThresholdCents,
  minimumOrderAmountCents,
  // Fail closed: without settings from the page, card payment is not offered.
  paymentOptions: offeredOptions = { card: false, instapay: false, vodafoneCash: false },
}: CheckoutFormProps) {
  const router = useRouter();
  const { cart, ready, subtotal, clearCart } = useCart();

  const checkoutTracked = useRef(false);
  const submitLock = useRef(false);
  useEffect(() => {
    if (!ready || checkoutTracked.current || cart.items.length === 0) return;
    checkoutTracked.current = true;
    track("InitiateCheckout", {
      content_ids: cart.items.map((i) => i.productId),
      content_type: "product",
      num_items: cart.items.reduce((n, i) => n + i.quantity, 0),
      value: subtotal / 100,
      currency: "EGP",
    });
  }, [ready, cart.items, subtotal]);

  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [shippingPhone, setShippingPhone] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [shippingCity, setShippingCity] = useState("");
  const [notes, setNotes] = useState("");
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [chosenMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  // The backend refused a card order (card payment was switched off after this page loaded).
  const [cardRefused, setCardRefused] = useState(false);
  const paymentOptions = useMemo(
    () => ({ ...offeredOptions, card: offeredOptions.card && !cardRefused }),
    [offeredOptions, cardRefused],
  );

  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<string>("");
  const [discountCents, setDiscountCents] = useState(0);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);

  // A code typed in the cart (same tab) is checked again here; the backend still decides the discount.
  const storedCouponTried = useRef(false);
  useEffect(() => {
    if (!ready || storedCouponTried.current || subtotal <= 0) return;
    storedCouponTried.current = true;
    const code = loadStoredCoupon();
    if (!code) return;
    validateCoupon(code, subtotal / 100)
      .then((result) => {
        if (result.valid) {
          setAppliedCoupon(code);
          setDiscountCents(Math.round(result.discountAmount * 100));
        } else {
          saveStoredCoupon("");
        }
      })
      .catch(() => undefined);
  }, [ready, subtotal]);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);

  const zone = useMemo(() => zones.find((z) => z.cityLabel === shippingCity) ?? null, [zones, shippingCity]);
  const zoneFeeCents = zone ? decimalToCents(zone.price) : null;

  const codEstimate = estimateTotals({
    subtotalCents: subtotal,
    discountCents,
    zoneFeeCents,
    freeShippingThresholdCents,
    codFeeCents,
    paymentMethod: "COD",
  });
  // The backend's COD limit applies before the COD fee is added.
  const codTotal = codEstimate.total - codEstimate.codFee;

  const cod = codAvailability({
    codEnabled,
    codTotalCents: codTotal,
    codMaxAmountCents,
  });

  // What the customer picked, or the first method that is on (card → COD → transfers).
  const paymentMethod: PaymentMethod | null =
    chosenMethod ?? defaultPaymentMethod(paymentOptions, cod.visible && cod.enabled);

  const totals = estimateTotals({
    subtotalCents: subtotal,
    discountCents,
    zoneFeeCents,
    freeShippingThresholdCents,
    codFeeCents,
    paymentMethod: paymentMethod ?? "ONLINE",
  });

  if (!ready) {
    return (
      // P5 (5.2): same footprint as the empty-cart message below (CLS 0.12 -> 0): the footer must not jump when the saved cart is read.
      <div className="flex flex-col items-center gap-4 py-16" aria-busy="true">
        <div className="h-7 w-32 animate-pulse rounded bg-rive-surface-2" />
        <div className="h-11 w-32 animate-pulse rounded-xl bg-rive-surface-2" />
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="text-lg font-bold text-rive-text">سلتك فارغة</p>
        <Link
          href="/shop"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-primary-dark"
        >
          تسوّقي الآن
        </Link>
      </div>
    );
  }

  const belowMinimum = subtotal < minimumOrderAmountCents;

  async function applyCoupon() {
    const code = couponInput.trim();
    if (!code) return;
    setApplyingCoupon(true);
    setCouponError(null);
    try {
      const result = await validateCoupon(code, subtotal / 100);
      if (!result.valid) {
        setAppliedCoupon("");
        setDiscountCents(0);
        setCouponError("الكوبون غير صالح");
        return;
      }
      setAppliedCoupon(code);
      setDiscountCents(Math.round(result.discountAmount * 100));
      saveStoredCoupon(code);
    } catch (error) {
      setAppliedCoupon("");
      setDiscountCents(0);
      if (error instanceof ApiError) {
        setCouponError(checkoutErrorMessage(error.status, error.message));
      } else {
        setCouponError("تعذر التحقق من الكوبون. حاولي مرة أخرى.");
      }
    } finally {
      setApplyingCoupon(false);
    }
  }

  function removeCoupon() {
    saveStoredCoupon("");
    setAppliedCoupon("");
    setDiscountCents(0);
    setCouponError(null);
    setCouponInput("");
  }

  function validateForm(): boolean {
    const errors: Record<string, string> = {};
    if (!isValidCustomerName(customerName)) {
      errors.customerName = "الاسم يجب أن يكون بين 2 و120 حرفًا";
    }
    if (customerEmail.trim() && !isValidEmail(customerEmail)) {
      errors.customerEmail = "من فضلك أدخلي بريدًا إلكترونيًا صحيحًا";
    }
    if (!isValidEgyptianPhone(shippingPhone)) {
      errors.shippingPhone = "من فضلك أدخلي رقم موبايل مصري صحيح";
    }
    if (!shippingAddress.trim()) {
      errors.shippingAddress = "العنوان مطلوب";
    }
    if (!shippingCity) {
      errors.shippingCity = "اختاري المدينة";
    }
    if (notes.trim().length > NOTES_MAX_LENGTH) {
      errors.notes = `الملاحظات يجب ألا تتجاوز ${NOTES_MAX_LENGTH} حرف`;
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    // Two clicks in the same tick both see submitting === false: the ref closes that gap (S5).
    if (submitting || submitLock.current) return;
    setSubmitError(null);
    if (!validateForm()) return;
    if (!paymentMethod) {
      setSubmitError(COPY.checkoutPage.noPaymentMethod);
      return;
    }
    if (paymentMethod === "COD" && !cod.enabled) {
      setSubmitError(cod.reason ?? "الدفع عند الاستلام غير متاح");
      return;
    }
    if (paymentMethod === "ONLINE" && !paymentOptions.card) {
      // Card is not offered: never send a card order.
      setPaymentMethod(null);
      setSubmitError(COPY.checkoutPage.cardUnavailable);
      return;
    }

    submitLock.current = true;
    setSubmitting(true);
    try {
      const values = {
        customerName,
        customerEmail,
        shippingAddress,
        shippingCity,
        shippingPhone,
        notes,
        couponCode: appliedCoupon,
        paymentMethod,
        marketingOptIn,
        adsConsent: readConsent() === "granted",
      };
      // One key per logical order (S5): the same order again keeps its key, a changed order gets a new one.
      let idempotencyKey: string;
      try {
        idempotencyKey = getOrCreateIdempotencyKey(fingerprintOrder(values, cart));
      } catch (keyError) {
        if (keyError instanceof SecureRandomUnavailableError) {
          // No secure random source: the order is NOT sent (S9).
          setSubmitError(pickMessage(MESSAGES.secureIdUnavailable));
          submitLock.current = false;
          setSubmitting(false);
          return;
        }
        throw keyError;
      }
      const body = buildOrderBody(
        values,
        cart,
        idempotencyKey,
        isUtmSendingEnabled() && readConsent() === "granted" ? loadUtm() : null,
      );
      const order = await createOrder(body);

      if (order.hasGuestAccess !== true) {
        // Shown as-is: routing it through checkoutErrorMessage would replace it with the generic 500 text.
        // The cart and the idempotency key are kept, so a retry returns the same order.
        setSubmitError("لم يتم استلام رمز الوصول للطلب من الخادم.");
        submitLock.current = false;
        setSubmitting(false);
        return;
      }

      clearIdempotencyKey();
      clearCart();
      saveStoredCoupon("");

      if (order.paymentMethod === "ONLINE") {
        try {
          const session = await createCheckoutSession(order.id);
          window.location.assign(session.redirectUrl);
        } catch {
          router.push(`/orders/${encodeURIComponent(order.orderNumber)}?payment=failed`);
        }
        return;
      }

      router.push(`/checkout/success?orderNumber=${encodeURIComponent(order.orderNumber)}`);
    } catch (error) {
      if (error instanceof ApiError && error.code === CARD_PAYMENT_UNAVAILABLE) {
        // No order was created. Hide the card option and let the customer pick another method.
        setCardRefused(true);
        setPaymentMethod(null);
        setSubmitError(COPY.checkoutPage.cardUnavailable);
      } else if (error instanceof ApiError) {
        setSubmitError(checkoutErrorMessage(error.status, error.message, error.code));
      } else {
        setSubmitError("تعذر الاتصال بالخادم. تأكدي من اتصالك بالإنترنت وحاولي مرة أخرى.");
      }
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6" noValidate>
      {/* Mobile Accordion Order Summary Header */}
      <div className="block md:hidden rounded-xl border border-rive-border bg-rive-surface">
        <button
          type="button"
          onClick={() => setMobileSummaryOpen(!mobileSummaryOpen)}
          className="flex min-h-[44px] w-full items-center justify-between px-4 py-3 text-sm font-bold text-rive-text"
        >
          <div className="flex items-center gap-2">
            <span>{COPY.checkoutPage.orderSummaryTitle}</span>
            <span className="text-xs text-primary font-bold">{formatEGP(totals.total)}</span>
          </div>
          {mobileSummaryOpen ? (
            <ChevronUp className="h-5 w-5 text-rive-text-soft" />
          ) : (
            <ChevronDown className="h-5 w-5 text-rive-text-soft" />
          )}
        </button>
        {mobileSummaryOpen && (
          <div className="border-t border-rive-border p-4 bg-rive-bg">
            <OrderSummaryContent cartItemsCount={cart.items.length} totals={totals} zone={zone} />
          </div>
        )}
      </div>

      {/* Global Submit Error Banner */}
      {submitError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
          {submitError}
        </div>
      )}

      {/* Minimum Order Warning */}
      {belowMinimum && (
        <div
          role="alert"
          className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-xs font-semibold text-primary"
        >
          الحد الأدنى للطلب هو {formatEGP(minimumOrderAmountCents)}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:gap-8">
        {/* Main Form Column */}
        <div className="flex flex-col gap-6 md:col-span-7 lg:col-span-8">
          {/* 1. Delivery Info Section */}
          <fieldset className="flex flex-col gap-4 rounded-2xl border border-rive-border bg-rive-surface p-5 sm:p-6">
            <legend className="px-2 text-base font-bold text-rive-text">
              1. {COPY.checkoutPage.deliverySectionTitle}
            </legend>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col">
                <label htmlFor="customerName" className={labelClass}>
                  الاسم بالكامل *
                </label>
                <input
                  id="customerName"
                  autoComplete="name"
                  aria-invalid={fieldErrors.customerName ? "true" : undefined}
                  aria-describedby={fieldErrors.customerName ? "customerName-error" : undefined}
                  name="customerName"
                  type="text"
                  required
                  maxLength={120}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className={inputClass}
                />
                {fieldErrors.customerName && (
                  <p id="customerName-error" role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {fieldErrors.customerName}
                  </p>
                )}
              </div>

              <div className="flex flex-col">
                <label htmlFor="shippingPhone" className={labelClass}>
                  رقم الموبايل *
                </label>
                <input
                  id="shippingPhone"
                  autoComplete="tel"
                  aria-invalid={fieldErrors.shippingPhone ? "true" : undefined}
                  aria-describedby={fieldErrors.shippingPhone ? "shippingPhone-error" : undefined}
                  name="shippingPhone"
                  type="tel"
                  required
                  dir="ltr"
                  inputMode="tel"
                  placeholder="01XXXXXXXXX"
                  value={shippingPhone}
                  onChange={(e) => setShippingPhone(e.target.value)}
                  className={inputClass}
                />
                {fieldErrors.shippingPhone && (
                  <p id="shippingPhone-error" role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {fieldErrors.shippingPhone}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col">
              <label htmlFor="customerEmail" className={labelClass}>
                البريد الإلكتروني (اختياري)
              </label>
              <input
                id="customerEmail"
                autoComplete="email"
                aria-invalid={fieldErrors.customerEmail ? "true" : undefined}
                aria-describedby={fieldErrors.customerEmail ? "customerEmail-error" : undefined}
                name="customerEmail"
                type="email"
                dir="ltr"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                className={inputClass}
              />
              {fieldErrors.customerEmail && (
                <p id="customerEmail-error" role="alert" className="mt-1 text-xs font-medium text-red-700">
                  {fieldErrors.customerEmail}
                </p>
              )}
            </div>

            <div className="flex flex-col">
              <label htmlFor="shippingCity" className={labelClass}>
                المدينة *
              </label>
              <select
                id="shippingCity"
                autoComplete="address-level2"
                aria-invalid={fieldErrors.shippingCity ? "true" : undefined}
                aria-describedby={fieldErrors.shippingCity ? "shippingCity-error" : undefined}
                name="shippingCity"
                required
                value={shippingCity}
                onChange={(e) => setShippingCity(e.target.value)}
                className={inputClass}
              >
                <option value="">{COPY.checkoutPage.selectCity}</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.cityLabel}>
                    {z.cityLabel} — {formatEGP(decimalToCents(z.price))}
                    {z.estimatedDays ? ` (${COPY.checkoutPage.deliveryEstimate(z.estimatedDays)})` : ""}
                  </option>
                ))}
              </select>
              {fieldErrors.shippingCity && (
                <p id="shippingCity-error" role="alert" className="mt-1 text-xs font-medium text-red-700">
                  {fieldErrors.shippingCity}
                </p>
              )}
            </div>

            <div className="flex flex-col">
              <label htmlFor="shippingAddress" className={labelClass}>
                العنوان بالتفصيل *
              </label>
              <textarea
                id="shippingAddress"
                autoComplete="street-address"
                aria-invalid={fieldErrors.shippingAddress ? "true" : undefined}
                aria-describedby={fieldErrors.shippingAddress ? "shippingAddress-error" : undefined}
                name="shippingAddress"
                required
                rows={2}
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                className="w-full rounded-xl border border-rive-border bg-rive-surface px-3.5 py-2.5 text-sm text-rive-text outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
              />
              {fieldErrors.shippingAddress && (
                <p id="shippingAddress-error" role="alert" className="mt-1 text-xs font-medium text-red-700">
                  {fieldErrors.shippingAddress}
                </p>
              )}
            </div>

            <div className="flex flex-col">
              <label htmlFor="notes" className={labelClass}>
                ملاحظات (اختياري)
              </label>
              <textarea
                id="notes"
                aria-invalid={fieldErrors.notes ? "true" : undefined}
                aria-describedby={fieldErrors.notes ? "notes-error" : undefined}
                name="notes"
                rows={2}
                maxLength={NOTES_MAX_LENGTH}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-rive-border bg-rive-surface px-3.5 py-2.5 text-sm text-rive-text outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
              />
              {fieldErrors.notes && (
                <p id="notes-error" role="alert" className="mt-1 text-xs font-medium text-red-700">
                  {fieldErrors.notes}
                </p>
              )}
            </div>

            <label htmlFor="marketingOptIn" className="flex items-start gap-2 text-xs text-rive-text-soft">
              <input
                id="marketingOptIn"
                name="marketingOptIn"
                type="checkbox"
                checked={marketingOptIn}
                onChange={(e) => setMarketingOptIn(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span>أوافق على استلام عروض وأخبار RIVÉ على رقمي (اختياري، وتقدري تطلبي إيقافها في أي وقت).</span>
            </label>
          </fieldset>

          {/* 2. Payment Method Section */}
          <fieldset className="flex flex-col gap-4 rounded-2xl border border-rive-border bg-rive-surface p-5 sm:p-6">
            <legend className="px-2 text-base font-bold text-rive-text">
              2. {COPY.checkoutPage.paymentSectionTitle}
            </legend>

            {paymentMethod === null && (
              <p role="alert" className="text-sm font-medium text-red-700">
                {COPY.checkoutPage.noPaymentMethod}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* COD Card */}
              {cod.visible && (
                <label
                  className={`flex flex-col gap-1 rounded-xl border p-4 text-right transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary ${
                    !cod.enabled
                      ? "cursor-not-allowed border-rive-border bg-rive-surface-2 opacity-60"
                      : paymentMethod === "COD"
                        ? "border-2 border-primary bg-primary/5 cursor-pointer"
                        : "border-rive-border bg-rive-surface hover:border-primary/40 cursor-pointer"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="COD"
                    disabled={!cod.enabled}
                    checked={paymentMethod === "COD"}
                    onChange={() => setPaymentMethod("COD")}
                    className="sr-only peer"
                  />
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-sm font-bold text-rive-text">
                      <Banknote aria-hidden="true" className="h-4 w-4 shrink-0 text-rive-text-soft" />
                      {COPY.checkoutPage.codLabel}
                    </span>
                    {codFeeCents > 0 && (
                      <span className="text-xs font-bold text-primary">(+{formatEGP(codFeeCents)})</span>
                    )}
                  </div>
                  <span className="text-xs text-rive-text-soft">الدفع نقداً عند استلام الشحنة</span>
                  {!cod.enabled && cod.reason && (
                    <span role="alert" className="mt-1 text-xs text-red-700 font-medium">
                      {cod.reason}
                    </span>
                  )}
                </label>
              )}

              {/* Transfers: InstaPay / Vodafone Cash (screenshot + owner review) */}
              {(
                [
                  [
                    "INSTAPAY",
                    paymentOptions.instapay,
                    COPY.checkoutPage.instapayLabel,
                    COPY.checkoutPage.instapayHint,
                  ],
                  [
                    "VODAFONE_CASH",
                    paymentOptions.vodafoneCash,
                    COPY.checkoutPage.vodafoneCashLabel,
                    COPY.checkoutPage.vodafoneCashHint,
                  ],
                ] as const
              )
                .filter(([, on]) => on)
                .map(([method, , label, hint]) => (
                  <label
                    key={method}
                    className={`flex flex-col gap-1 rounded-xl border p-4 text-right transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary cursor-pointer ${
                      paymentMethod === method
                        ? "border-2 border-primary bg-primary/5"
                        : "border-rive-border bg-rive-surface hover:border-primary/40"
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={method}
                      checked={paymentMethod === method}
                      onChange={() => setPaymentMethod(method)}
                      className="sr-only peer"
                    />
                    <span className="flex items-center gap-2 text-sm font-bold text-rive-text">
                      <Smartphone aria-hidden="true" className="h-4 w-4 shrink-0 text-rive-text-soft" />
                      {label}
                    </span>
                    <span className="text-xs text-rive-text-soft">{hint}</span>
                  </label>
                ))}
              {/* Online Payment Card */}
              {paymentOptions.card && (
                <label
                  className={`flex flex-col gap-1 rounded-xl border p-4 text-right transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary cursor-pointer ${
                    paymentMethod === "ONLINE"
                      ? "border-2 border-primary bg-primary/5"
                      : "border-rive-border bg-rive-surface hover:border-primary/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="ONLINE"
                    checked={paymentMethod === "ONLINE"}
                    onChange={() => setPaymentMethod("ONLINE")}
                    className="sr-only peer"
                  />
                  <span className="flex items-center gap-2 text-sm font-bold text-rive-text">
                    <CreditCard aria-hidden="true" className="h-4 w-4 shrink-0 text-rive-text-soft" />
                    {COPY.checkoutPage.onlineLabel}
                  </span>
                  <span className="text-xs text-rive-text-soft">فيزا أو ماستركارد أو ميزة</span>
                </label>
              )}
            </div>
            {paymentMethod === "COD" && totals.codFee > 0 && (
              <p data-testid="cod-fee-note" className="text-xs font-medium text-rive-text">
                {COPY.checkoutPage.codFeeNote(formatEGP(totals.codFee))}
              </p>
            )}
          </fieldset>

          {/* 3. Coupon Section */}
          <fieldset className="flex flex-col gap-3 rounded-2xl border border-rive-border bg-rive-surface p-5 sm:p-6">
            <legend className="px-2 text-base font-bold text-rive-text">
              3. {COPY.checkoutPage.couponSectionTitle}
            </legend>

            <div className="flex gap-2">
              <input
                id="couponCode"
                name="couponCode"
                type="text"
                dir="ltr"
                aria-label="كود الكوبون"
                placeholder="أدخلي كود الخصم"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                className={inputClass}
              />
              <button
                type="button"
                onClick={applyCoupon}
                disabled={applyingCoupon || !couponInput.trim()}
                className="shrink-0 min-h-[44px] rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-primary-dark disabled:opacity-40"
              >
                {applyingCoupon ? COPY.checkoutPage.applyingCoupon : COPY.checkoutPage.applyCoupon}
              </button>
            </div>

            {couponError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {couponError}
              </p>
            )}

            {appliedCoupon && (
              <div className="flex items-center justify-between rounded-xl bg-primary/10 px-3.5 py-2 text-xs font-bold text-primary">
                <span>{COPY.checkoutPage.appliedCoupon(appliedCoupon, formatEGP(discountCents))}</span>
                <button
                  type="button"
                  onClick={removeCoupon}
                  className="text-xs text-rive-text-soft underline hover:text-red-700 transition-colors"
                >
                  {COPY.checkoutPage.removeCoupon}
                </button>
              </div>
            )}
          </fieldset>

          {/* Reassurance Points */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-2xl border border-rive-border bg-rive-surface-2 p-4 text-xs text-rive-text">
            <div className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4 text-primary shrink-0" />
              <span>{COPY.checkoutPage.reassurance[0]}</span>
            </div>
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-primary shrink-0" />
              <span>{COPY.checkoutPage.reassurance[1]}</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
              <span>{COPY.checkoutPage.reassurance[2]}</span>
            </div>
          </div>
        </div>

        {/* Desktop Sidebar Column */}
        <div className="hidden md:block md:col-span-5 lg:col-span-4">
          <div className="sticky top-24 flex flex-col gap-4 rounded-2xl border border-rive-border bg-rive-surface p-6 shadow-xs">
            <OrderSummaryContent cartItemsCount={cart.items.length} totals={totals} zone={zone} />

            <button
              type="submit"
              disabled={submitting || belowMinimum}
              className="mt-2 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting
                ? COPY.checkoutPage.submitting
                : COPY.checkoutPage.confirmOrderWithTotal(formatEGP(totals.total))}
            </button>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Bar on Mobile. It sits above the site's bottom navigation (4rem high, z-40,
          shown below lg); at bottom-0 the navigation covered it and the button could not be tapped. */}
      <div
        data-testid="checkout-mobile-bar"
        className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] left-0 right-0 z-30 border-t border-rive-border bg-rive-bg p-4 shadow-lg md:hidden"
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[10px] text-rive-text-soft">الإجمالي</p>
            <p className="text-base font-bold text-primary">{formatEGP(totals.total)}</p>
          </div>
          <button
            type="submit"
            disabled={submitting || belowMinimum}
            className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-40"
          >
            {submitting
              ? COPY.checkoutPage.submitting
              : COPY.checkoutPage.confirmOrderWithTotal(formatEGP(totals.total))}
          </button>
        </div>
      </div>

      {/* Spacer for sticky mobile bottom bar */}
      <div className="h-16 md:hidden" />
    </form>
  );
}
