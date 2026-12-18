import type { Metadata } from "next";
import { headers } from "next/headers";
import { Tajawal, Cinzel, Amiri } from "next/font/google";
import "./globals.css";
import { ApiError, getCategories, getPublicSiteSettings } from "@/lib/api";
import { SEARCH_INDEXING_ENABLED, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/seo";
import { cspNonceMode } from "@/lib/csp";
import type { Category } from "@/lib/types";
import { CartProvider } from "@/components/cart-context";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { AnnouncementBar } from "@/components/announcement-bar";
import { MaintenancePage } from "@/components/maintenance-page";
import { WhatsappFloat } from "@/components/whatsapp-float";
import { BottomNav } from "@/components/bottom-nav";
import { UtmCapture } from "@/components/utm-capture";
import { MetaPixel } from "@/components/meta-pixel";
import { siteJsonLd } from "@/lib/site-jsonld";
import { loadPublishedSlugs } from "@/lib/page-lines";
import { ConsentBanner } from "@/components/consent-banner";
import { VisitCounter } from "@/components/visit-counter";
import { GuestSessionMigrator } from "@/components/guest-session-migrator";

const tajawal = Tajawal({
  variable: "--font-tajawal",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "700"],
  display: "swap",
});

const cinzel = Cinzel({
  variable: "--font-cinzel",
  subsets: ["latin"],
  weight: ["600"],
  display: "swap",
});

// P5 (5.2): headlines only. Arabic glyphs only (Latin letters in a headline fall back to Tajawal, which is in the font stack) and NOT preloaded:
// Tajawal (body, prices) and Cinzel (the logo) are the critical fonts; a late headline font swaps in without moving the layout.
const amiri = Amiri({
  variable: "--font-amiri",
  subsets: ["arabic"],
  weight: ["400"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "RIVÉ — أناقة تدوم",
  description: SITE_DESCRIPTION,
  // What WhatsApp, Facebook and Telegram show when the store link is shared.
  // The picture comes from app/opengraph-image.tsx.
  openGraph: {
    type: "website",
    locale: "ar_EG",
    siteName: SITE_NAME,
    url: "/",
    title: "RIVÉ — أناقة تدوم",
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "RIVÉ — أناقة تدوم",
    description: SITE_DESCRIPTION,
  },
  robots: SEARCH_INDEXING_ENABLED
    ? { index: true, follow: true }
    : { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let publicSettings;
  let backendInMaintenance = false;
  try {
    publicSettings = await getPublicSiteSettings();
  } catch (error) {
    // A 503 from the backend means the store is closed for maintenance.
    backendInMaintenance = error instanceof ApiError && error.status === 503;
    publicSettings = null;
  }

  if (publicSettings?.isMaintenanceMode || backendInMaintenance) {
    return (
      <html lang="ar" dir="rtl" className={`${tajawal.variable} ${cinzel.variable} ${amiri.variable} antialiased`}>
        <body className="min-h-screen bg-rive-bg font-body text-rive-text">
          <MaintenancePage storeName={publicSettings?.storeName} />
        </body>
      </html>
    );
  }

  let categories: Category[] = [];
  try {
    categories = await getCategories();
  } catch {
    categories = [];
  }

  // CSP_NONCE (build-time flag, off by default): with it on, the page is rendered per request and the pixel snippet carries the
  // request's nonce. With it off nothing is read from the request and the pages stay cached.
  const nonce =
    cspNonceMode(process.env.CSP_NONCE) === "off" ? undefined : ((await headers()).get("x-nonce") ?? undefined);

  // D3: the anonymous visit counter is off unless the server sets VISIT_COUNTER_ENABLED=true (read at request time).
  const visitCounterEnabled = process.env.VISIT_COUNTER_ENABLED === "true";

  // Footer links to the owner's policy pages show only for pages that exist (an empty install shows none).
  const policyPages = await loadPublishedSlugs(["return-policy", "faq"]);

  return (
    <html lang="ar" dir="rtl" className={`${tajawal.variable} ${cinzel.variable} ${amiri.variable} antialiased`}>
      <body className="flex min-h-screen flex-col bg-rive-bg font-body text-rive-text pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0">
        {siteJsonLd(publicSettings).map((ld) => (
          <script
            key={String(ld["@type"])}
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }}
          />
        ))}
        <UtmCapture />
        <GuestSessionMigrator />
        <MetaPixel pixelId={publicSettings?.metaPixelId} nonce={nonce} />
        <VisitCounter enabled={visitCounterEnabled} />
        <CartProvider>
          <AnnouncementBar settings={publicSettings} />
          <Header settings={publicSettings} categories={categories} />
          <div className="flex-1">{children}</div>
          <Footer settings={publicSettings} categories={categories} pages={policyPages} />
          <WhatsappFloat whatsappNumber={publicSettings?.whatsappNumber} />
          <BottomNav />
          <ConsentBanner pixelId={publicSettings?.metaPixelId} analytics={visitCounterEnabled} />
        </CartProvider>
      </body>
    </html>
  );
}
