import { getPublicSiteSettings, getShippingZones } from "@/lib/api";
import { firstPlainLine, loadOptionalPage } from "@/lib/page-lines";
import { decimalToCents } from "@/lib/money";
import { CartView } from "@/components/cart-view";
import { MaintenancePage } from "@/components/maintenance-page";
import { pageMetadata } from "@/lib/seo-meta";

export const metadata = pageMetadata({ title: "سلة التسوق", path: "/cart", noindex: true });

export const revalidate = 60;

export default async function CartPage() {
  let settings;
  try {
    settings = await getPublicSiteSettings();
  } catch {
    return (
      <main className="mx-auto flex max-w-3xl flex-col items-center justify-center gap-4 px-4 py-16 text-center">
        <h1 className="text-xl font-bold text-rive-text">حدث خطأ أثناء تحميل إعدادات المتجر</h1>
        <p className="text-sm text-rive-text-soft">من فضلك أعيدي المحاولة لاحقاً.</p>
      </main>
    );
  }

  if (settings.isMaintenanceMode) {
    return <MaintenancePage storeName={settings.storeName} />;
  }

  // Optional extras: a missing page or an unreachable zone list only hides the line, never breaks the cart.
  const [policyPage, zones] = await Promise.all([
    loadOptionalPage("return-policy"),
    getShippingZones().catch(() => []),
  ]);
  const returnPolicyAvailable = Boolean(policyPage && firstPlainLine(policyPage.contentAr));
  const zonePrices = zones.map((z) => decimalToCents(z.price)).filter((c) => Number.isFinite(c));
  const shippingFromCents = zonePrices.length > 0 ? Math.min(...zonePrices) : null;

  const freeShippingCents = settings.freeShippingThreshold ? decimalToCents(settings.freeShippingThreshold) : null;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
      <h1 className="text-2xl font-bold text-rive-text">حقيبة التسوق</h1>
      <CartView
        freeShippingThresholdCents={freeShippingCents}
        minimumOrderAmountCents={decimalToCents(settings.minimumOrderAmount)}
        shippingFromCents={shippingFromCents}
        returnPolicyAvailable={returnPolicyAvailable}
      />
    </main>
  );
}
