import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/seo";
import { safeHttpUrl } from "@/lib/safe-url";

type SiteLinks = {
  logoUrl?: string | null;
  facebookUrl?: string | null;
  instagramUrl?: string | null;
  tiktokUrl?: string | null;
} | null;

/**
 * Organization + WebSite structured data for the layout (S4-8). P5: the logo and the social profiles the owner entered in the dashboard
 * are added when they are real http(s) addresses (Google uses `logo` and `sameAs` for the brand panel).
 */
export function siteJsonLd(settings?: SiteLinks): Array<Record<string, unknown>> {
  const logo = safeHttpUrl(settings?.logoUrl);
  const sameAs = [settings?.facebookUrl, settings?.instagramUrl, settings?.tiktokUrl]
    .map((u) => safeHttpUrl(u))
    .filter((u): u is string => u !== null);
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      ...(logo ? { logo } : {}),
      ...(sameAs.length ? { sameAs } : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      url: SITE_URL,
      inLanguage: "ar-EG",
    },
  ];
}
