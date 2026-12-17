import { getPublicSiteSettings } from "@/lib/api";
import { CheckoutSuccess } from "@/components/checkout-success";
import { pageMetadata } from "@/lib/seo-meta";

export const metadata = pageMetadata({ title: "تم استلام طلبك", path: "/checkout/success", noindex: true });

interface CheckoutSuccessPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function CheckoutSuccessPage({ searchParams }: CheckoutSuccessPageProps) {
  const params = await searchParams;
  const raw = params.orderNumber;
  const orderNumber = (Array.isArray(raw) ? raw[0] : raw) ?? "";

  let whatsappNumber: string | null = null;
  let instapayAddress: string | null = null;
  let vodafoneCashNumber: string | null = null;
  try {
    const settings = await getPublicSiteSettings();
    whatsappNumber = settings.whatsappNumber;
    instapayAddress = settings.instapayAddress ?? null;
    vodafoneCashNumber = settings.vodafoneCashNumber ?? null;
  } catch {
    // Keep as null on error
  }

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold text-rive-text">تأكيد الطلب</h1>
      <CheckoutSuccess
        orderNumber={orderNumber}
        whatsappNumber={whatsappNumber}
        instapayAddress={instapayAddress}
        vodafoneCashNumber={vodafoneCashNumber}
      />
    </main>
  );
}
