"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { isValidEgyptianPhone } from "@/lib/checkout";
import { MESSAGES, pickMessage } from "@/lib/messages";
import { hasGuestAccess } from "@/lib/api";
import { stashTrackingPhone } from "@/lib/tracking-handoff";

export default function TrackPage() {
  const router = useRouter();
  const [orderNumber, setOrderNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedOrder = orderNumber.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedOrder) return;
    setError(null);

    // The backend needs the phone (S4). Only an order placed in this browser can be opened without one (the access
    // is an HttpOnly cookie; only its presence can be asked). Otherwise the phone is required before anything is sent.
    if (!trimmedPhone && !(await hasGuestAccess(trimmedOrder))) {
      setError(pickMessage(MESSAGES.phoneRequired));
      return;
    }
    if (trimmedPhone && !isValidEgyptianPhone(trimmedPhone)) {
      setError(pickMessage(MESSAGES.phoneInvalid));
      return;
    }

    // The phone is handed over in memory, never in the URL (F-07): history, Referer, access logs and
    // analytics page views would all keep it.
    stashTrackingPhone(trimmedOrder, trimmedPhone);
    router.push(`/orders/${encodeURIComponent(trimmedOrder)}`);
  }

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">
      <h1 className="text-2xl font-bold text-rive-brown">تتبع الطلب</h1>
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-3 rounded-xl border border-rive-gold-light bg-white p-4"
        noValidate
      >
        <label htmlFor="orderNumber" className="text-sm font-semibold text-rive-brown">
          رقم الطلب
        </label>
        <input
          id="orderNumber"
          name="orderNumber"
          type="text"
          dir="ltr"
          required
          placeholder="مثال: RIV-123456-AB12"
          value={orderNumber}
          onChange={(e) => setOrderNumber(e.target.value)}
          className="w-full rounded-xl border border-rive-gold-light bg-white px-3 py-2.5 text-sm text-rive-brown outline-none focus:border-rive-gold"
        />

        <label htmlFor="phone" className="text-sm font-semibold text-rive-brown">
          رقم الهاتف المسجّل في الطلب
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          dir="ltr"
          placeholder="01xxxxxxxxx"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="w-full rounded-xl border border-rive-gold-light bg-white px-3 py-2.5 text-sm text-rive-brown outline-none focus:border-rive-gold"
        />

        {error && (
          <p role="alert" className="text-xs font-semibold text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={!orderNumber.trim()}
          className="w-full rounded-xl bg-rive-brown px-6 py-3 text-base font-bold text-white transition-colors hover:bg-rive-brown-dark disabled:opacity-40"
        >
          تتبع الطلب
        </button>
      </form>
    </main>
  );
}
