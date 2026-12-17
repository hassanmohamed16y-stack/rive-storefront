"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ApiError,
  PAYMENT_REDIRECT_REJECTED,
  cancelOrder,
  createCheckoutSession,
  forgetGuestAccess,
  hasGuestAccess,
} from "@/lib/api";
import { checkoutErrorMessage, isValidEgyptianPhone } from "@/lib/checkout";
import { MESSAGES, pickMessage } from "@/lib/messages";
import { PHONE_REQUIRED, lookupOrder } from "@/lib/tracking";
import { clearTrackingPhone, peekTrackingPhone, stripPhoneFromUrl } from "@/lib/tracking-handoff";
import { OrderProgress } from "@/components/order-progress";
import { formatDecimal, OrderSummaryCard } from "@/components/order-view";
import type { OrderDetails } from "@/lib/types";

function trackingErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    // Nothing was sent: there is no valid phone and this browser has no access to the order.
    if (err.code === PHONE_REQUIRED) return pickMessage(MESSAGES.phoneRequired);
    return checkoutErrorMessage(err.status, err.message, err.code);
  }
  return "تعذر تتبع الطلب. تأكدي من رقم الطلب ورقم الهاتف.";
}

function isPaymentPending(paymentStatus: string): boolean {
  return paymentStatus.toUpperCase() !== "PAID";
}

interface OrderTrackingProps {
  orderNumber: string;
  /** Tests only. In the app the phone arrives in memory from /track (lib/tracking-handoff.ts), never in the URL. */
  initialPhone?: string;
}

export function OrderTracking({ orderNumber, initialPhone = "" }: OrderTrackingProps) {
  const [order, setOrder] = useState<OrderDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState(() => initialPhone || peekTrackingPhone(orderNumber));
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [retryingPayment, setRetryingPayment] = useState(false);
  const [forgetting, setForgetting] = useState(false);
  // Whether this browser holds access to the order (the HttpOnly cookie is only ever asked about, never read).
  const [access, setAccess] = useState(false);
  const accessRef = useRef(false);

  const fetchOrder = useCallback(
    async (phoneNum: string) => {
      setLoading(true);
      setError(null);
      try {
        // Phone when it is valid, otherwise this browser's own order access; never an empty phone (S4).
        setOrder(await lookupOrder(orderNumber, phoneNum, accessRef.current));
      } catch (err) {
        setError(trackingErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [orderNumber],
  );

  useEffect(() => {
    let active = true;
    stripPhoneFromUrl(); // an old link with ?phone= must not keep the number in the address bar
    hasGuestAccess(orderNumber)
      .then((has) => {
        accessRef.current = has;
        if (active) setAccess(has);
        return lookupOrder(orderNumber, initialPhone || peekTrackingPhone(orderNumber), has);
      })
      .then((tracked) => {
        if (active) {
          setOrder(tracked);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(trackingErrorMessage(err));
          setLoading(false);
        }
      })
      .finally(clearTrackingPhone); // answered: the number is no longer kept anywhere

    return () => {
      active = false;
    };
  }, [orderNumber, initialPhone]);

  /** The phone form: nothing is sent unless the phone is filled in and valid. */
  function submitPhone(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = phone.trim();
    if (!trimmed) {
      setError(pickMessage(MESSAGES.phoneRequired));
      return;
    }
    if (!isValidEgyptianPhone(trimmed)) {
      setError(pickMessage(MESSAGES.phoneInvalid));
      return;
    }
    void fetchOrder(trimmed);
  }

  if (loading) {
    return <p className="py-16 text-center text-sm text-rive-text-soft">جارٍ تحميل تفاصيل الطلب…</p>;
  }

  if (error || !order) {
    return (
      <div className="flex flex-col gap-4 rounded-xl border border-rive-border bg-rive-surface p-6 shadow-xs">
        <p role="alert" className="text-sm font-bold text-rive-text text-center">
          {error || "الطلب غير موجود."}
        </p>
        <form onSubmit={submitPhone} className="flex flex-col gap-3" noValidate>
          <label htmlFor="trackPhoneInput" className="text-xs font-semibold text-rive-text-soft">
            أدخلي رقم الهاتف المرتبط بالطلب
          </label>
          <input
            id="trackPhoneInput"
            name="phone"
            type="tel"
            dir="ltr"
            placeholder="01xxxxxxxxx"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full rounded-xl border border-rive-border bg-rive-surface px-3 py-2.5 text-sm text-rive-text outline-none focus:border-primary"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-primary px-6 py-2.5 text-xs font-bold text-white transition-colors hover:bg-primary-dark"
          >
            إعادة المحاولة
          </button>
        </form>
        <div className="text-center pt-2">
          <Link href="/track" className="text-xs font-semibold text-primary underline">
            تتبع طلب آخر
          </Link>
        </div>
      </div>
    );
  }

  const currentStatus = order.status || (order as unknown as { orderStatus?: string }).orderStatus;
  const canCancel = currentStatus === "PENDING" && access;
  const canRetryPayment =
    order.paymentMethod === "ONLINE" && currentStatus === "PENDING" && isPaymentPending(order.paymentStatus) && access;

  async function handleCancel() {
    if (cancelling || !access) return;
    setActionError(null);
    setCancelling(true);
    try {
      await cancelOrder(orderNumber);
      await fetchOrder(phone);
    } catch (err) {
      if (err instanceof ApiError) {
        setActionError(checkoutErrorMessage(err.status, err.message, err.code));
      } else {
        setActionError("تعذر إلغاء الطلب. حاولي مرة أخرى.");
      }
    } finally {
      setCancelling(false);
    }
  }

  /** Removes this order's access from THIS browser (the HttpOnly cookie entry). The order itself is untouched. */
  async function handleForget() {
    if (forgetting) return;
    setForgetting(true);
    setActionError(null);
    try {
      await forgetGuestAccess(orderNumber);
      accessRef.current = false;
      setAccess(false);
    } catch {
      setActionError("تعذر حذف الوصول من هذا الجهاز. حاولي مرة أخرى.");
    } finally {
      setForgetting(false);
    }
  }

  async function handleRetryPayment() {
    if (retryingPayment || !order?.id || !access) return;
    setActionError(null);
    setRetryingPayment(true);
    try {
      const session = await createCheckoutSession(order.id);
      window.location.assign(session.redirectUrl);
    } catch (err) {
      if (err instanceof ApiError) {
        setActionError(
          err.code === PAYMENT_REDIRECT_REJECTED
            ? pickMessage(MESSAGES.paymentRedirectRejected)
            : checkoutErrorMessage(err.status, err.message, err.code),
        );
      } else {
        setActionError("تعذر بدء عملية الدفع. حاولي مرة أخرى.");
      }
      setRetryingPayment(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <OrderProgress status={currentStatus} />
      <OrderSummaryCard order={order} />

      {order.items && order.items.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-rive-border bg-rive-surface p-5 shadow-xs">
          <h3 className="text-sm font-bold text-rive-text pb-2 border-b border-rive-border">
            بنود الطلب ({order.items.length})
          </h3>
          <ul className="flex flex-col gap-2.5">
            {order.items.map((item, idx) => {
              const name =
                item.productName || item.productVariant?.product?.name || item.name || item.title || `منتج ${idx + 1}`;
              const size = item.size ?? item.productVariant?.size;
              const price = item.unitPrice ?? item.price;
              return (
                <li key={idx} className="flex items-center justify-between text-xs text-rive-text">
                  <div className="flex flex-col">
                    <span className="font-bold">{name}</span>
                    {size && <span className="text-[10px] text-rive-text-soft">المقاس: {size}</span>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-rive-text-soft">× {item.quantity}</span>
                    {price !== undefined && price !== null && (
                      <span className="font-bold text-primary">{formatDecimal(price)}</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {actionError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {actionError}
        </p>
      )}

      {canRetryPayment && (
        <button
          type="button"
          onClick={handleRetryPayment}
          disabled={retryingPayment}
          className="w-full rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-primary-dark disabled:opacity-40"
        >
          {retryingPayment ? "جارٍ التحويل للدفع…" : "إعادة محاولة الدفع"}
        </button>
      )}

      {canCancel && (
        <button
          type="button"
          onClick={handleCancel}
          disabled={cancelling}
          className="w-full rounded-xl border border-rive-border bg-rive-surface px-6 py-3 text-sm font-bold text-rive-text transition-colors hover:bg-rive-surface-2 disabled:opacity-40"
        >
          {cancelling ? "جارٍ إلغاء الطلب…" : "إلغاء الطلب"}
        </button>
      )}

      {access && (
        <button
          type="button"
          onClick={handleForget}
          disabled={forgetting}
          data-testid="forget-guest-access"
          className="text-center text-xs font-semibold text-rive-text-soft underline disabled:opacity-40"
        >
          {forgetting ? "جارٍ الحذف…" : "احذفي وصول هذا الطلب من هذا الجهاز"}
        </button>
      )}
    </div>
  );
}
