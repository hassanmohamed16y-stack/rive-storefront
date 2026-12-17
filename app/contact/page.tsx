import Link from "next/link";
import { Phone, Mail, Clock, MapPin, MessageCircle, Globe } from "lucide-react";
import { getPublicSiteSettings } from "@/lib/api";
import { COPY } from "@/lib/copy";
import { buildWhatsappUrl, cleanPhoneNumber } from "@/lib/whatsapp";
import type { PublicSiteSettings } from "@/lib/types";
import { pageMetadata } from "@/lib/seo-meta";

export const metadata = pageMetadata({
  title: "تواصل معنا",
  description: "طرق التواصل مع فريق RIVÉ.",
  path: "/contact",
});

export const revalidate = 60;

export default async function ContactPage() {
  let settings: PublicSiteSettings | null = null;
  try {
    settings = await getPublicSiteSettings();
  } catch {
    // Keep as null on error
  }

  const phone = settings?.phone || null;
  const whatsappNumber = settings?.whatsappNumber || phone;
  const email = settings?.email || null;
  const businessHours = settings?.businessHours || null;
  const address = settings?.address || null;

  const instagramUrl = settings?.instagramUrl || null;
  const facebookUrl = settings?.facebookUrl || null;
  const tiktokUrl = settings?.tiktokUrl || null;

  const hasPhoneCard = Boolean(phone || whatsappNumber);
  const hasEmailCard = Boolean(email);
  const hasHoursCard = Boolean(businessHours);
  const hasAddressCard = Boolean(address);
  const hasSocial = Boolean(instagramUrl || facebookUrl || tiktokUrl);

  const hasAnyContact = hasPhoneCard || hasEmailCard || hasHoursCard || hasAddressCard || hasSocial;

  const whatsappUrl = buildWhatsappUrl(whatsappNumber, "مرحباً، أود التواصل مع كونسيرج RIVÉ");

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-10 px-4 py-12 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col items-center gap-3 text-center">
        <h1 className="text-2xl sm:text-3xl font-bold text-rive-text">{COPY.contact.title}</h1>
        <p className="text-sm font-semibold text-primary">{COPY.contact.subtitle}</p>
        <p className="text-sm text-rive-text-soft max-w-xl leading-relaxed">{COPY.contact.body}</p>
      </div>

      {!hasAnyContact ? (
        /* Empty State */
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-rive-border bg-rive-surface p-12 text-center shadow-xs">
          <p className="text-sm font-medium text-rive-text-soft">{COPY.contact.emptyState}</p>
          <Link
            href="/shop"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-primary-dark"
          >
            {COPY.contact.backToShop}
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {/* Main WhatsApp Concierge CTA */}
          {whatsappUrl && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-success/20 bg-success/5 p-6 text-center">
              <p className="text-xs font-bold text-success">خدمة العميلات الفورية عبر الواتساب</p>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-success px-8 py-3 text-sm font-bold text-white transition-opacity hover:opacity-90 shadow-xs"
              >
                <MessageCircle className="h-5 w-5" />
                <span>{COPY.contact.whatsappButton}</span>
              </a>
            </div>
          )}

          {/* Info Cards Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Phone & WhatsApp Card */}
            {hasPhoneCard && (
              <div
                data-testid="contact-card-phone"
                className="flex flex-col gap-2 rounded-2xl border border-rive-border bg-rive-surface p-6 shadow-xs"
              >
                <div className="flex items-center gap-3 text-primary">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
                    <Phone className="h-5 w-5" />
                  </div>
                  <h2 className="text-sm font-bold text-rive-text">{COPY.contact.phoneLabel}</h2>
                </div>
                <div className="mt-2 flex flex-col gap-1 text-xs text-rive-text-soft">
                  {phone && (
                    <a
                      href={`tel:${cleanPhoneNumber(phone)}`}
                      dir="ltr"
                      className="hover:text-primary font-medium transition-colors text-right"
                    >
                      {phone}
                    </a>
                  )}
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-success hover:underline"
                    >
                      محادثة عبر الواتساب
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Email Card */}
            {hasEmailCard && email && (
              <div
                data-testid="contact-card-email"
                className="flex flex-col gap-2 rounded-2xl border border-rive-border bg-rive-surface p-6 shadow-xs"
              >
                <div className="flex items-center gap-3 text-primary">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
                    <Mail className="h-5 w-5" />
                  </div>
                  <h2 className="text-sm font-bold text-rive-text">{COPY.contact.emailLabel}</h2>
                </div>
                <div className="mt-2 text-xs text-rive-text-soft">
                  <a href={`mailto:${email}`} dir="ltr" className="hover:text-primary font-medium transition-colors">
                    {email}
                  </a>
                </div>
              </div>
            )}

            {/* Business Hours Card */}
            {hasHoursCard && businessHours && (
              <div
                data-testid="contact-card-hours"
                className="flex flex-col gap-2 rounded-2xl border border-rive-border bg-rive-surface p-6 shadow-xs"
              >
                <div className="flex items-center gap-3 text-primary">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
                    <Clock className="h-5 w-5" />
                  </div>
                  <h2 className="text-sm font-bold text-rive-text">{COPY.contact.hoursLabel}</h2>
                </div>
                <p className="mt-2 text-xs text-rive-text-soft leading-relaxed">{businessHours}</p>
              </div>
            )}

            {/* Address Card */}
            {hasAddressCard && address && (
              <div
                data-testid="contact-card-address"
                className="flex flex-col gap-2 rounded-2xl border border-rive-border bg-rive-surface p-6 shadow-xs"
              >
                <div className="flex items-center gap-3 text-primary">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
                    <MapPin className="h-5 w-5" />
                  </div>
                  <h2 className="text-sm font-bold text-rive-text">{COPY.contact.addressLabel}</h2>
                </div>
                <p className="mt-2 text-xs text-rive-text-soft leading-relaxed">{address}</p>
              </div>
            )}
          </div>

          {/* Social Links Row */}
          {hasSocial && (
            <div className="flex flex-col items-center gap-3 pt-4 border-t border-rive-border">
              <p className="text-xs font-bold text-rive-text-soft">تابعينا على شبكات التواصل الاجتماعي</p>
              <div className="flex items-center gap-3 flex-wrap justify-center">
                {instagramUrl && (
                  <a
                    href={instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rive-border bg-rive-surface px-4 py-2 text-xs font-bold text-rive-text hover:text-primary hover:border-primary transition-colors"
                  >
                    <Globe className="h-4 w-4 text-primary" />
                    <span>إنستجرام</span>
                  </a>
                )}
                {facebookUrl && (
                  <a
                    href={facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rive-border bg-rive-surface px-4 py-2 text-xs font-bold text-rive-text hover:text-primary hover:border-primary transition-colors"
                  >
                    <Globe className="h-4 w-4 text-primary" />
                    <span>فيسبوك</span>
                  </a>
                )}
                {tiktokUrl && (
                  <a
                    href={tiktokUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rive-border bg-rive-surface px-4 py-2 text-xs font-bold text-rive-text hover:text-primary hover:border-primary transition-colors"
                  >
                    <Globe className="h-4 w-4 text-primary" />
                    <span>تيك توك</span>
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
