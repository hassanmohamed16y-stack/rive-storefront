import type { MetadataRoute } from "next";
import { SEARCH_INDEXING_ENABLED, SITE_URL } from "@/lib/seo";

// Meta's link checker must be able to read the site (WhatsApp Business onboarding
// verifies the website). These crawlers do not index the store in search engines.
const META_CRAWLERS = ["facebookexternalhit", "meta-externalagent", "Facebot"];

export default function robots(): MetadataRoute.Robots {
  if (!SEARCH_INDEXING_ENABLED) {
    return {
      rules: [
        { userAgent: META_CRAWLERS, allow: "/" },
        { userAgent: "*", disallow: "/" },
      ],
    };
  }
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/checkout", "/cart", "/orders", "/track", "/api/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
