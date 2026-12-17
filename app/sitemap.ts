import type { MetadataRoute } from "next";
import { getCollections, getProducts, getStaticPage } from "@/lib/api";
import { SITE_URL } from "@/lib/seo";

// Rebuilt at most once an hour so new products show up without a deploy.
export const revalidate = 3600;

const SITEMAP_PAGE_SLUGS = ["return-policy", "faq", "terms", "about-us", "size-guide"];

const STATIC_PATHS = ["/", "/shop", "/categories", "/collections", "/offers", "/under-200", "/about", "/contact"];

/** Every page a shopper can land on. Cart, checkout and order pages are private and left out. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = STATIC_PATHS.map((path) => ({
    url: `${SITE_URL}${path === "/" ? "" : path}`,
    changeFrequency: path === "/" || path === "/shop" ? "daily" : "weekly",
    priority: path === "/" ? 1 : 0.7,
  }));

  // Category filters (/shop?category=...) are NOT listed: they are noindex with canonical /shop (shopMetadata), and a sitemap must only list
  // URLs that may be indexed. If the owner decides to index category pages, give them their own route first.

  // Real modification dates are not exposed by the public API, so none is claimed (a constant "now" tells
  // crawlers every URL changed on every build).
  try {
    for (const collection of await getCollections(3600)) {
      entries.push({
        url: `${SITE_URL}/collections/${encodeURIComponent(collection.slug)}`,
        changeFrequency: "weekly",
        priority: 0.6,
      });
    }
  } catch {
    // keep what we have
  }

  // Only pages that exist and are published (an unpublished page is a 404). "privacy" stays out until the owner writes it.
  for (const slug of SITEMAP_PAGE_SLUGS) {
    try {
      const page = await getStaticPage(slug, 3600);
      if (page.isPublished === false) continue;
      entries.push({ url: `${SITE_URL}/pages/${slug}`, changeFrequency: "monthly", priority: 0.4 });
    } catch {
      // missing page: not listed
    }
  }

  try {
    for (let page = 1; page <= 20; page++) {
      const res = await getProducts({ page, limit: 100 }, 3600);
      for (const product of res.data) {
        entries.push({
          url: `${SITE_URL}/product/${encodeURIComponent(product.slug)}`,
          changeFrequency: "weekly",
          priority: 0.8,
        });
      }
      if (page >= (res.meta?.totalPages ?? 1)) break;
    }
  } catch {
    // keep what we have
  }

  return entries;
}
