import type { OrderStatus } from "@/lib/types";

/** The happy path a customer sees, in order. PAID counts as the "confirmed" step. */
export const PROGRESS_STEPS: {
  key: "PENDING" | "CONFIRMED" | "PROCESSING" | "SHIPPED" | "DELIVERED";
  label: string;
}[] = [
  { key: "PENDING", label: "تم استلام الطلب" },
  { key: "CONFIRMED", label: "تم التأكيد" },
  { key: "PROCESSING", label: "قيد التجهيز" },
  { key: "SHIPPED", label: "تم الشحن" },
  { key: "DELIVERED", label: "تم التسليم" },
];

const STEP_INDEX: Partial<Record<OrderStatus, number>> = {
  PENDING: 0,
  CONFIRMED: 1,
  PAID: 1,
  PROCESSING: 2,
  SHIPPED: 3,
  DELIVERED: 4,
};

export type OrderProgress = { kind: "steps"; current: number } | { kind: "stopped"; label: string };

/** Where the order is on the happy path, or why it stopped (cancelled, refunded, expired). */
export function getOrderProgress(status: string | null | undefined): OrderProgress | null {
  if (!status) return null;
  if (status === "CANCELLED") return { kind: "stopped", label: "تم إلغاء الطلب" };
  if (status === "REFUNDED") return { kind: "stopped", label: "تم استرداد المبلغ" };
  if (status === "EXPIRED") return { kind: "stopped", label: "انتهت مهلة الطلب" };
  const index = STEP_INDEX[status as OrderStatus];
  return index === undefined ? null : { kind: "steps", current: index };
}

const CARRIER_LABELS: Record<string, string> = { bosta: "بوسطة" };

/** Shipping company name for display; unknown carriers are shown as stored. */
export function carrierLabel(carrier: string | null | undefined): string {
  if (!carrier) return "";
  return CARRIER_LABELS[carrier.trim().toLowerCase()] ?? carrier;
}
