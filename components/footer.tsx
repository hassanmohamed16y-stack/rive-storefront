import Link from "next/link";
import { Truck, RotateCcw, Sparkles } from "lucide-react";
import type { Category, SiteSettings } from "@/lib/types";
import { COPY } from "@/lib/copy";
import { validPixelId } from "@/lib/pixel";
import { ConsentSettingsButton } from "./consent-settings-button";

interface FooterProps {
  settings: SiteSettings | null;
  categories?: Category[];
  /** Slugs of the owner's pages that exist; a policy link shows only when its page does. */
  pages?: readonly string[];
}

export function Footer({ settings, categories, pages = [] }: FooterProps) {
  const currentYear = new Date().getFullYear();

  const valuePillars = [
    {
      icon: Truck,
      title: COPY.footer.pillars[0].title,
      description: COPY.footer.pillars[0].description,
    },
    {
      icon: RotateCcw,
      title: COPY.footer.pillars[1].title,
      description: COPY.footer.pillars[1].description,
    },
    {
      icon: Sparkles,
      title: COPY.footer.pillars[2].title,
      description: COPY.footer.pillars[2].description,
    },
  ];

  return (
    <footer className="mt-12 bg-rive-ink text-white/90">
      {/* Value Propositions Row */}
      <div className="border-b border-white/10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            {valuePillars.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div key={pillar.title} className="flex items-center gap-4 text-right">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-rive-gold/40 text-rive-gold-soft">
                    <Icon className="h-5 w-5" strokeWidth={1.5} />
                  </div>
                  <div>
                    <h2 className="text-sm font-medium text-white">{pillar.title}</h2>
                    <p className="mt-1 text-sm text-white/60">{pillar.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4 Columns Row */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {/* Column 1: About */}
          <div className="flex flex-col gap-3">
            <span className="font-cinzel text-xl font-semibold tracking-[0.2em] text-rive-gold-soft">
              {settings?.storeName || "RIVÉ"}
            </span>
            <p className="text-sm text-white/60 leading-relaxed">{COPY.footer.aboutBrand.description}</p>
          </div>

          {/* Column 2: Quick Links / Categories */}
          <div className="flex flex-col gap-3">
            <h2 className="text-sm font-medium text-white">{COPY.footer.quickLinks.title}</h2>
            <ul className="flex flex-col text-sm text-white/60">
              <li>
                <Link href="/shop" className="inline-flex min-h-11 items-center hover:text-white transition-colors">
                  {COPY.header.nav.shop}
                </Link>
              </li>
              {categories && categories.length > 0 ? (
                categories.slice(0, 4).map((cat) => (
                  <li key={cat.id}>
                    <Link
                      href={`/shop?category=${encodeURIComponent(cat.slug)}`}
                      className="inline-flex min-h-11 items-center hover:text-white transition-colors"
                    >
                      {cat.name}
                    </Link>
                  </li>
                ))
              ) : (
                <>
                  <li>
                    <Link
                      href="/categories"
                      className="inline-flex min-h-11 items-center hover:text-white transition-colors"
                    >
                      {COPY.header.nav.categories}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/collections"
                      className="inline-flex min-h-11 items-center hover:text-white transition-colors"
                    >
                      {COPY.header.nav.collections}
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* Column 3: Customer Service */}
          <div className="flex flex-col gap-3 text-sm">
            <h2 className="text-sm font-medium text-white">{COPY.footer.customerService.title}</h2>
            {settings?.phone && (
              <p className="text-white/60">
                <span className="font-medium text-white/90">{COPY.footer.customerService.phoneLabel} </span>
                <span dir="ltr" className="inline-block">
                  {settings.phone}
                </span>
              </p>
            )}
            <ul className="text-white/60">
              <li>
                <Link href="/about" className="inline-flex min-h-11 items-center hover:text-white transition-colors">
                  {COPY.header.nav.about}
                </Link>
              </li>
              <li>
                <Link href="/contact" className="inline-flex min-h-11 items-center hover:text-white transition-colors">
                  {COPY.header.nav.contact}
                </Link>
              </li>
              <li>
                <Link href="/track" className="inline-flex min-h-11 items-center hover:text-white transition-colors">
                  {COPY.footer.policies.trackOrder}
                </Link>
              </li>
            </ul>
            <h2 className="mt-2 text-sm font-medium text-white">{COPY.footer.policies.title}</h2>
            <ul className="text-white/60">
              {pages.includes("return-policy") && (
                <li>
                  <Link
                    href="/pages/return-policy"
                    className="inline-flex min-h-11 items-center hover:text-white transition-colors"
                  >
                    {COPY.footer.policies.returnPolicy}
                  </Link>
                </li>
              )}
              {pages.includes("faq") && (
                <li>
                  <Link
                    href="/pages/faq"
                    className="inline-flex min-h-11 items-center hover:text-white transition-colors"
                  >
                    {COPY.footer.policies.faq}
                  </Link>
                </li>
              )}
              <li>
                <Link
                  href="/pages/terms"
                  className="inline-flex min-h-11 items-center hover:text-white transition-colors"
                >
                  {COPY.footer.policies.terms}
                </Link>
              </li>
              <li>
                <Link
                  href="/pages/privacy"
                  className="inline-flex min-h-11 items-center hover:text-white transition-colors"
                >
                  {COPY.footer.policies.privacy}
                </Link>
              </li>
              {validPixelId((settings as { metaPixelId?: string | null } | null)?.metaPixelId) && (
                <li>
                  <ConsentSettingsButton />
                </li>
              )}
            </ul>
          </div>

          {/* Column 4: Social Media */}
          <div className="flex flex-col gap-3">
            <h2 className="text-sm font-medium text-white">{COPY.footer.social.title}</h2>
            <div className="flex flex-col text-sm text-white/60">
              {settings?.instagramUrl && (
                <a
                  href={settings.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center hover:text-white transition-colors"
                >
                  إنستجرام (Instagram)
                </a>
              )}
              {settings?.facebookUrl && (
                <a
                  href={settings.facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center hover:text-white transition-colors"
                >
                  فيسبوك (Facebook)
                </a>
              )}
              {settings?.tiktokUrl && (
                <a
                  href={settings.tiktokUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center hover:text-white transition-colors"
                >
                  تيك توك (TikTok)
                </a>
              )}
              {!settings?.instagramUrl && !settings?.facebookUrl && !settings?.tiktokUrl && (
                <p className="text-white/60 text-xs">تابعونا على وسائل التواصل الاجتماعي</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Bar */}
      <div className="border-t border-white/10 py-5">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6 lg:px-8 text-xs text-white/60">
          <p>{COPY.footer.copyright(currentYear)}</p>
          <p className="font-medium">{COPY.footer.currency}</p>
        </div>
      </div>
    </footer>
  );
}
