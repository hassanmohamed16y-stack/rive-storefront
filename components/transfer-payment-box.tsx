"use client";

import { useRef, useState } from "react";
import { Check, Copy, ImageUp, Loader2 } from "lucide-react";
import { ApiError, uploadPaymentProof } from "@/lib/api";
import { checkoutErrorMessage } from "@/lib/checkout";
import { shrinkImage, uploadProblem } from "@/lib/shrink-image";
import { formatDecimal } from "@/components/order-view";
import type { OrderDetails } from "@/lib/types";

interface TransferPaymentBoxProps {
  order: OrderDetails;
  instapayAddress: string | null;
  vodafoneCashNumber: string | null;
  /** Called after the screenshot is saved so the page can reload the order. */
  onUploaded: () => void;
}

/**
 * For InstaPay / Vodafone Cash orders: where to send the money, a copy button,
 * and the screenshot upload. The owner then confirms the transfer by hand.
 */
export function TransferPaymentBox({
  order,
  instapayAddress,
  vodafoneCashNumber,
  onUploaded,
}: TransferPaymentBoxProps) {
  const isInstapay = order.paymentMethod === "INSTAPAY";
  const destination = (isInstapay ? instapayAddress : vodafoneCashNumber) ?? "";
  const methodName = isInstapay ? "إنستا باي" : "فودافون كاش";
  const inputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const sent = Boolean(order.paymentProofUrl);
  const deadline = order.reservationExpiresAt ? new Date(order.reservationExpiresAt) : null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(destination);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the number is still visible to copy by hand.
    }
  }

  async function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const blob = await shrinkImage(file);
      const problem = uploadProblem(blob);
      if (problem) {
        setError(problem);
        return;
      }
      setPreview(URL.createObjectURL(blob));
      await uploadPaymentProof(order.orderNumber, blob, blob === file ? file.name : "transfer.jpg");
      onUploaded();
    } catch (err) {
      setPreview(null);
      setError(
        err instanceof ApiError
          ? checkoutErrorMessage(err.status, err.message)
          : "الصورة موصلتش. اتأكدي من النت وجربي تاني.",
      );
    } finally {
      setUploading(false);
    }
  }

  if (sent) {
    return (
      <section className="flex flex-col items-center gap-2 rounded-2xl border border-success/40 bg-success/5 p-5 text-center">
        <Check className="h-6 w-6 text-success" aria-hidden />
        <h3 className="text-sm font-bold text-rive-text">وصلتنا صورة التحويل 🤍</h3>
        <p className="text-xs text-rive-text-soft">
          هنراجع التحويل ونأكد طلبك في أقرب وقت. لو بعتي صورة غلط، تقدري تبعتي صورة تانية.
        </p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="mt-1 text-xs font-bold text-primary underline underline-offset-4 disabled:opacity-50"
        >
          {uploading ? "جارٍ الرفع…" : "بعت صورة تانية"}
        </button>
        <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={onPick} />
        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl border-2 border-primary/40 bg-primary/5 p-5">
      <h3 className="text-base font-bold text-rive-text">خطوة أخيرة: حوّلي المبلغ بـ{methodName}</h3>

      <ol className="flex flex-col gap-3 text-sm text-rive-text">
        <li className="flex flex-col gap-1">
          <span className="text-xs font-bold text-rive-text-soft">1. المبلغ</span>
          <span className="text-lg font-bold text-primary">{formatDecimal(order.totalAmount)}</span>
        </li>
        <li className="flex flex-col gap-1">
          <span className="text-xs font-bold text-rive-text-soft">
            2. حوّلي على {isInstapay ? "عنوان إنستا باي" : "رقم فودافون كاش"}
          </span>
          <div className="flex items-center gap-2">
            <bdi
              dir="ltr"
              className="flex-1 rounded-xl border border-rive-border bg-rive-surface px-3 py-2.5 font-mono text-sm font-bold"
            >
              {destination}
            </bdi>
            <button
              type="button"
              onClick={copy}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rive-border bg-rive-surface px-3 text-xs font-bold text-rive-text hover:border-primary"
            >
              {copied ? (
                <Check className="h-4 w-4 text-success" aria-hidden />
              ) : (
                <Copy className="h-4 w-4" aria-hidden />
              )}
              {copied ? "اتنسخ" : "نسخ"}
            </button>
          </div>
        </li>
        <li className="flex flex-col gap-2">
          <span className="text-xs font-bold text-rive-text-soft">3. ابعتيلنا سكرين شوت التحويل</span>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <ImageUp className="h-4 w-4" aria-hidden />
            )}
            {uploading ? "جارٍ رفع الصورة…" : "ارفعي صورة التحويل"}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="صورة التحويل"
            onChange={onPick}
          />
          {preview && uploading && (
            // eslint-disable-next-line @next/next/no-img-element -- local preview of the picked photo
            <img
              src={preview}
              alt="صورة التحويل"
              className="max-h-48 w-auto self-start rounded-lg border border-rive-border"
            />
          )}
          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}
        </li>
      </ol>

      {deadline && (
        <p className="text-[11px] text-rive-text-soft">
          القطع محجوزة ليكي لحد{" "}
          {deadline.toLocaleString("ar-EG", {
            weekday: "long",
            hour: "numeric",
            minute: "2-digit",
            timeZone: "Africa/Cairo",
          })}
          . لو التحويل موصلش لحد الوقت ده الطلب بيتلغي تلقائي.
        </p>
      )}
    </section>
  );
}
