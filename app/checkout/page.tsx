import { getPublicSiteSettings, getShippingZones } from "@/lib/api";
import { decimalToCents } from "@/lib/money";
import { paymentOptionsFrom } from "@/lib/checkout";
import { CheckoutForm } from "@/components/checkout-form";
import { MaintenancePage } from "@/components/maintenance-page";
import type { PublicSiteSettings, ShippingZone } from "@/lib/types";
import { pageMetadata } from "@/lib/seo-meta";

export const metadata = pageMetadata({ title: "إتمام الطلب", path: "/checkout", noindex: true });

export const revalidate = 60;

export default async function CheckoutPage() {
  let settings: PublicSiteSettings;
  let zones: ShippingZone[];

  try {
    const [s, z] = await Promise.all([getPublicSiteSettings(), getShippingZones()]);
    settings = s;
    zones = z;
  } catch {
    return (
      <main className="mx-auto flex max-w-3xl flex-col items-center justify-center gap-4 px-4 py-16 text-center">
        <h1 className="text-xl font-bold text-rive-text">تعذر تحميل بيانات الشحن وإعدادات المتجر</h1>
        <p className="text-sm text-rive-text-soft">يرجى التأكد من اتصالك بالإنترنت وإعادة المحاولة.</p>
      </main>
    );
  }

  if (settings.isMaintenanceMode) {
    return <MaintenancePage storeName={settings.storeName} />;
  }

  const freeShippingCents = settings.freeShippingThreshold ? decimalToCents(settings.freeShippingThreshold) : null;

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-bold text-rive-text">إتمام الطلب</h1>
      <CheckoutForm
        zones={zones}
        codEnabled={settings.codEnabled}
        codFeeCents={decimalToCents(settings.codFee)}
        codMaxAmountCents={settings.codMaxAmount === null ? null : decimalToCents(settings.codMaxAmount)}
        freeShippingThresholdCents={freeShippingCents}
        minimumOrderAmountCents={decimalToCents(settings.minimumOrderAmount)}
        paymentOptions={paymentOptionsFrom(settings)}
      />
    </main>
  );
}
