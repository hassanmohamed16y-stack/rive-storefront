import { OrderTracking } from "@/components/order-tracking";
import { pageMetadata } from "@/lib/seo-meta";

export const metadata = pageMetadata({ title: "تفاصيل الطلب", path: "/orders", noindex: true });

interface OrderPageProps {
  params: Promise<{ orderNumber: string }>;
}

// The phone is deliberately NOT read from the URL (F-07): a phone in a query string ends up in history,
// Referer headers, access logs and analytics. /track hands it over in memory (lib/tracking-handoff.ts).
export default async function OrderPage({ params }: OrderPageProps) {
  const { orderNumber } = await params;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">
      <h1 className="text-2xl font-bold text-rive-brown">تتبع الطلب</h1>
      <OrderTracking orderNumber={orderNumber} />
    </main>
  );
}
