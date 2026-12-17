"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, getOrder } from "@/lib/api";
import { checkoutErrorMessage, orderStatusLabel } from "@/lib/checkout";
import { formatEGP } from "@/lib/money";
import { carrierLabel } from "@/lib/order-progress";
import type { OrderDetails } from "@/lib/types";
import { safeHttpUrl } from "@/lib/safe-url";

/** Format a backend Decimal string defensively for display. */
export function formatDecimal(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  const num = typeof value === "number" ? value : Number(value);
  if (isNaN(num)) return String(value);
  try {
    return formatEGP(Math.round(num * 100));
  } catch {
    return String(value);
  }
}

export type GuestOrderState =
  | { state: "loading" }
  | { state: "no-token" }
  | { state: "error"; status: number; message: string }
  | { state: "ready"; order: OrderDetails };

/**
 * Load a guest order through the storefront's /api/guest gateway, which adds this browser's access token (an HttpOnly
 * cookie, never readable here). Without access for the order the state is "no-token".
 */
export function useGuestOrder(orderNumber: string): {
  result: GuestOrderState;
  refresh: () => Promise<OrderDetails | null>;
} {
  const [result, setResult] = useState<GuestOrderState>({ state: "loading" });

  const fetchState = useCallback(async (): Promise<{
    next: GuestOrderState;
    order: OrderDetails | null;
  }> => {
    if (!orderNumber) {
      return { next: { state: "no-token" }, order: null };
    }
    try {
      const order = await getOrder(orderNumber);
      return { next: { state: "ready", order }, order };
    } catch (error) {
      if (error instanceof ApiError && error.code === "GUEST_ACCESS_MISSING") {
        return { next: { state: "no-token" }, order: null };
      }
      if (error instanceof ApiError) {
        return {
          next: {
            state: "error",
            status: error.status,
            message: checkoutErrorMessage(error.status, error.message),
          },
          order: null,
        };
      }
      return {
        next: {
          state: "error",
          status: 0,
          message: "تعذر الاتصال بالخادم. تأكدي من اتصالك بالإنترنت.",
        },
        order: null,
      };
    }
  }, [orderNumber]);

  const refresh = useCallback(async (): Promise<OrderDetails | null> => {
    const { next, order } = await fetchState();
    setResult(next);
    return order;
  }, [fetchState]);

  useEffect(() => {
    let active = true;
    void fetchState().then(({ next }) => {
      if (active) setResult(next);
    });
    return () => {
      active = false;
    };
  }, [fetchState]);

  return { result, refresh };
}

/** Order totals + shipping info card shared by the success and tracking pages. */
export function OrderSummaryCard({ order }: { order: OrderDetails }) {
  const status = order.status || (order as unknown as { orderStatus?: string }).orderStatus;
  const discount = order.discount ?? (order as unknown as { discountAmount?: string }).discountAmount;
  const discountNum = discount !== undefined && discount !== null ? Number(discount) : 0;
  const codFeeNum = order.codFee !== undefined && order.codFee !== null ? Number(order.codFee) : 0;
  const shippingFeeNum = order.shippingFee !== undefined && order.shippingFee !== null ? Number(order.shippingFee) : 0;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-rive-border bg-rive-surface p-5 text-sm text-rive-text shadow-xs">
      <div className="flex items-center justify-between pb-2 border-b border-rive-border">
        <span className="font-medium text-rive-text-soft">رقم الطلب</span>
        <bdi className="font-bold text-rive-text">{order.orderNumber}</bdi>
      </div>
      <div className="flex items-center justify-between pb-2 border-b border-rive-border">
        <span className="font-medium text-rive-text-soft">الحالة</span>
        <span data-testid="order-status" className="font-bold text-primary">
          {orderStatusLabel(status)}
        </span>
      </div>

      {order.shippingCity && (
        <div className="flex items-center justify-between pb-2 border-b border-rive-border">
          <span className="font-medium text-rive-text-soft">المدينة</span>
          <span className="font-bold text-rive-text">{order.shippingCity}</span>
        </div>
      )}

      <div className="flex items-center justify-between pb-2 border-b border-rive-border">
        <span className="font-medium text-rive-text-soft">طريقة الدفع</span>
        <span className="font-bold text-rive-text">
          {order.paymentMethod === "COD"
            ? "الدفع عند الاستلام"
            : order.paymentMethod === "INSTAPAY"
              ? "إنستا باي"
              : order.paymentMethod === "VODAFONE_CASH"
                ? "فودافون كاش"
                : "الدفع بالبطاقة"}
        </span>
      </div>

      <dl className="flex flex-col gap-2 pt-2">
        <div className="flex items-center justify-between text-xs text-rive-text-soft">
          <dt>المجموع الفرعي</dt>
          <dd className="font-semibold text-rive-text">{formatDecimal(order.subtotal)}</dd>
        </div>
        {discountNum > 0 && (
          <div className="flex items-center justify-between text-xs text-primary font-semibold">
            <dt>الخصم</dt>
            <dd>−{formatDecimal(discount)}</dd>
          </div>
        )}
        <div className="flex items-center justify-between text-xs text-rive-text-soft">
          <dt>الشحن</dt>
          <dd className="font-semibold text-rive-text">
            {shippingFeeNum === 0 ? "شحن مجاني" : formatDecimal(order.shippingFee)}
          </dd>
        </div>
        {codFeeNum > 0 && (
          <div className="flex items-center justify-between text-xs text-rive-text-soft">
            <dt>رسوم الدفع عند الاستلام</dt>
            <dd className="font-semibold text-rive-text">{formatDecimal(order.codFee)}</dd>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-rive-border pt-3 text-base font-bold text-primary">
          <dt>الإجمالي</dt>
          <dd>{formatDecimal(order.totalAmount)}</dd>
        </div>
      </dl>

      {(Boolean(order.carrier) || Boolean(order.trackingNumber) || Boolean(order.trackingUrl)) && (
        <div className="flex flex-col gap-1 border-t border-rive-border pt-3 text-xs text-rive-text">
          <h3 className="font-bold">معلومات الشحن</h3>
          {order.carrier && <p>شركة الشحن: {carrierLabel(order.carrier)}</p>}
          {order.trackingNumber && (
            <p>
              رقم التتبع: <bdi>{order.trackingNumber}</bdi>
            </p>
          )}
          {safeHttpUrl(order.trackingUrl) && (
            <a
              href={safeHttpUrl(order.trackingUrl)!}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-primary underline"
            >
              تتبعي الشحنة
            </a>
          )}
        </div>
      )}
    </div>
  );
}
