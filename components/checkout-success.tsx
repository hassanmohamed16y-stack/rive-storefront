"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, MessageCircle, ShoppingBag } from "lucide-react";
import { getPublicSiteSettings } from "@/lib/api";
import { COPY } from "@/lib/copy";
import { trackOrderPlacedOnce, trackPurchaseOnce } from "@/lib/pixel";
import { buildWhatsappUrl } from "@/lib/whatsapp";
import { formatDecimal, OrderSummaryCard, useGuestOrder } from "@/components/order-view";
import { TransferPaymentBox } from "@/components/transfer-payment-box";
import { isTransferMethod } from "@/lib/checkout";

const POLL_INTERVAL_MS = 3_000;
const MAX_POLL_ATTEMPTS = 10;

function isPaid(paymentStatus: string, status: string): boolean {
  return paymentStatus.toUpperCase() === "PAID" || status === "PAID";
}

interface CheckoutSuccessProps {
  orderNumber: string;
  whatsappNumber?: string | null;
  /** Where InstaPay / Vodafone Cash customers send the money. */
  instapayAddress?: string | null;
  vodafoneCashNumber?: string | null;
}

/**
 * Success page content. Never assumes the payment succeeded just because the
 * customer landed here: for ONLINE orders it polls the backend (every 3s, up
 * to 10 attempts) until the payment is confirmed.
 */
export function CheckoutSuccess({
  orderNumber,
  whatsappNumber: initialWhatsapp,
  instapayAddress = null,
  vodafoneCashNumber = null,
}: CheckoutSuccessProps) {
  const { result, refresh } = useGuestOrder(orderNumber);
  const [pollsExhausted, setPollsExhausted] = useState(false);
  const [whatsapp, setWhatsapp] = useState<string | null>(initialWhatsapp ?? null);
  const attemptsRef = useRef(0);

  useEffect(() => {
    if (initialWhatsapp === undefined) {
      getPublicSiteSettings()
        .then((s) => setWhatsapp(s.whatsappNumber))
        .catch(() => {});
    }
  }, [initialWhatsapp]);

  const status =
    result.state === "ready"
      ? result.order.status || (result.order as unknown as { orderStatus?: string }).orderStatus
      : "";

  // Ads (S4-5): Purchase only once the payment is confirmed (including when the poll later sees it paid);
  // an unpaid order is reported as the custom event "OrderPlaced". Each is sent once per order.
  useEffect(() => {
    if (result.state !== "ready") return;
    if (isPaid(result.order.paymentStatus, status ?? "")) {
      const total = Number(result.order.totalAmount);
      if (Number.isFinite(total)) trackPurchaseOnce(result.order.orderNumber, total);
    } else {
      trackOrderPlacedOnce(result.order.orderNumber);
    }
  }, [result, status]);

  const shouldPoll =
    result.state === "ready" &&
    result.order.paymentMethod === "ONLINE" &&
    !isPaid(result.order.paymentStatus, status) &&
    status !== "CANCELLED" &&
    status !== "EXPIRED" &&
    !pollsExhausted;

  useEffect(() => {
    if (!shouldPoll) return;
    const timer = setTimeout(() => {
      attemptsRef.current += 1;
      if (attemptsRef.current >= MAX_POLL_ATTEMPTS) {
        setPollsExhausted(true);
      }
      void refresh();
    }, POLL_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [shouldPoll, refresh, result]);

  if (!orderNumber) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="text-sm font-bold text-rive-text">رقم الطلب غير موجود.</p>
        <Link
          href="/shop"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-xs font-bold text-white transition-colors hover:bg-primary-dark"
        >
          {COPY.confirmation.continueShopping}
        </Link>
      </div>
    );
  }

  if (result.state === "loading") {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <p className="text-sm font-medium text-rive-text-soft">جارٍ تحميل الطلب…</p>
      </div>
    );
  }

  if (result.state === "no-token" || result.state === "error") {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p role="alert" className="text-sm font-bold text-rive-text">
          {result.state === "no-token" ? "لا نملك صلاحية عرض هذا الطلب من هذا المتصفح." : result.message}
        </p>
        <Link
          href="/track"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-xs font-bold text-white transition-colors hover:bg-primary-dark"
        >
          تتبع الطلب
        </Link>
      </div>
    );
  }

  const { order } = result;
  const orderStatusVal = order.status || (order as unknown as { orderStatus?: string }).orderStatus;
  const paid = isPaid(order.paymentStatus, orderStatusVal);

  let heading: string;
  let sub: string | null = null;
  let isSuccessIcon = false;

  if (paid) {
    heading = COPY.confirmation.paidTitle;
    sub = COPY.confirmation.paidSubtitle;
    isSuccessIcon = true;
  } else if (order.paymentMethod === "COD") {
    heading = COPY.confirmation.codTitle;
    sub = COPY.confirmation.codSubtitle;
    isSuccessIcon = true;
  } else if (
    isTransferMethod(order.paymentMethod) &&
    (orderStatusVal === "CANCELLED" || orderStatusVal === "EXPIRED")
  ) {
    heading = COPY.confirmation.transferExpiredTitle;
    sub = COPY.confirmation.transferExpiredSubtitle;
  } else if (isTransferMethod(order.paymentMethod)) {
    heading = order.paymentProofUrl ? COPY.confirmation.transferReviewTitle : COPY.confirmation.transferTitle;
    sub = order.paymentProofUrl ? COPY.confirmation.transferReviewSubtitle : COPY.confirmation.transferSubtitle;
    isSuccessIcon = Boolean(order.paymentProofUrl);
  } else if (shouldPoll) {
    heading = COPY.confirmation.pollingTitle;
    sub = COPY.confirmation.pollingSubtitle;
  } else {
    heading = COPY.confirmation.unconfirmedTitle;
    sub = COPY.confirmation.unconfirmedSubtitle;
  }

  const whatsappUrl = buildWhatsappUrl(whatsapp, `مرحباً، أود الاستفسار عن طلبي رقم ${order.orderNumber}`);

  return (
    <div className="flex flex-col gap-6">
      {/* Header Status Card */}
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-rive-border bg-rive-surface p-6 text-center shadow-xs">
        <div
          className={`flex h-16 w-16 items-center justify-center rounded-full ${
            isSuccessIcon ? "bg-success/10 text-success" : "bg-primary/10 text-primary"
          }`}
        >
          {isSuccessIcon ? <CheckCircle2 className="h-8 w-8" /> : <Clock className="h-8 w-8 animate-pulse" />}
        </div>

        <h2 className="text-xl font-bold text-rive-text">{heading}</h2>
        {sub && <p className="text-xs text-rive-text-soft max-w-md">{sub}</p>}

        <div className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-rive-surface-2 px-3 py-1 text-xs font-bold text-rive-text">
          <span>رقم الطلب:</span>
          <bdi className="text-primary">#{order.orderNumber}</bdi>
        </div>
        <SaveOrderNumber orderNumber={order.orderNumber} />
      </div>

      {isTransferMethod(order.paymentMethod) &&
        !paid &&
        orderStatusVal !== "CANCELLED" &&
        orderStatusVal !== "EXPIRED" && (
          <TransferPaymentBox
            order={order}
            instapayAddress={instapayAddress}
            vodafoneCashNumber={vodafoneCashNumber}
            onUploaded={() => void refresh()}
          />
        )}

      {/* Order Summary Card */}
      <OrderSummaryCard order={order} />

      {/* Order Items List (if returned) */}
      {order.items && order.items.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-rive-border bg-rive-surface p-5 shadow-xs">
          <h3 className="text-sm font-bold text-rive-text pb-2 border-b border-rive-border">
            بنود الطلب ({order.items.length})
          </h3>
          <ul className="flex flex-col gap-2.5">
            {order.items.map((item, idx) => {
              const name =
                item.productVariant?.product?.name || item.productName || item.name || item.title || `منتج ${idx + 1}`;
              const size = item.productVariant?.size ?? item.size;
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

      {/* Actions Row */}
      <div className="flex flex-col gap-3 sm:flex-row">
        {whatsappUrl && (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-success px-6 py-3 text-xs font-bold text-white transition-opacity hover:opacity-90"
          >
            <MessageCircle className="h-4 w-4" />
            <span>{COPY.confirmation.whatsappConcierge}</span>
          </a>
        )}

        <Link
          href="/shop"
          className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-rive-border bg-rive-surface px-6 py-3 text-xs font-bold text-rive-text transition-colors hover:bg-rive-surface-2"
        >
          <ShoppingBag className="h-4 w-4" />
          <span>{COPY.confirmation.continueShopping}</span>
        </Link>
      </div>
    </div>
  );
}

/** The shopper keeps her order number (and its tracking link) in her own WhatsApp. */
export function saveOrderText(orderNumber: string, origin: string): string {
  return `طلبي من RIVÉ رقم ${orderNumber}\nللمتابعة: ${origin}/orders/${encodeURIComponent(orderNumber)}`;
}

function SaveOrderNumber({ orderNumber }: { orderNumber: string }) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const text = saveOrderText(orderNumber, origin);
  return (
    <a
      href={`https://wa.me/?text=${encodeURIComponent(text)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="text-xs font-bold text-primary underline underline-offset-4"
    >
      احفظي رقم الطلب على واتساب
    </a>
  );
}
