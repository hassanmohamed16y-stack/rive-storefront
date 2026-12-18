import { getCollections, getProducts, getStaticPage } from "@/lib/api";
import { SITE_URL } from "@/lib/seo";

/** One child sitemap holds this many product URLs (the protocol allows 50,000; smaller files are cheaper to build and fetch). */
export const PRODUCTS_PER_SITEMAP = 1000;

/** The product list answers at most this many rows per request. */
const API_PAGE_SIZE = 100;
const API_PAGES_PER_SITEMAP = PRODUCTS_PER_SITEMAP / API_PAGE_SIZE;
const REVALIDATE = 3600;

const SITEMAP_PAGE_SLUGS = ["return-policy", "faq", "terms", "about-us", "size-guide"];
const STATIC_PATHS = ["/", "/shop", "/categories", "/collections", "/offers", "/under-200", "/about", "/contact"];

export interface SitemapUrl {
  url: string;
  lastModified?: string;
  changeFrequency: "daily" | "weekly" | "monthly";
  priority: number;
}

export const STATIC_SITEMAP_FILE = "pages.xml";
export const productSitemapFile = (n: number) => `products-${n}.xml`;

/** "products-3.xml" -> 3, anything else -> null. Page numbers start at 1. */
export function parseProductSitemapFile(file: string): number | null {
  const m = /^products-([1-9]\d{0,5})\.xml$/.exec(file);
  return m ? Number(m[1]) : null;
}

/** Valid W3C date-time only: a missing or unreadable date is left out instead of guessed. */
export function toLastmod(value: unknown): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

/** Number of product sitemaps for a product count (0 products -> 0 files). */
export function productSitemapCount(totalProducts: number): number {
  return totalProducts > 0 ? Math.ceil(totalProducts / PRODUCTS_PER_SITEMAP) : 0;
}

/** Total number of public products (one small request). Throws when the API cannot be read. */
export async function countProducts(): Promise<number> {
  const res = await getProducts({ page: 1, limit: 1 }, REVALIDATE);
  const total = res.meta?.total;
  return typeof total === "number" && total > 0 ? total : 0;
}

/** Fixed pages, collections and published info pages. Private pages (cart, checkout, orders) are never listed. */
export async function staticSitemapUrls(): Promise<SitemapUrl[]> {
  const entries: SitemapUrl[] = STATIC_PATHS.map((path) => ({
    url: `${SITE_URL}${path === "/" ? "" : path}`,
    changeFrequency: path === "/" || path === "/shop" ? "daily" : "weekly",
    priority: path === "/" ? 1 : 0.7,
  }));

  // Category filters (/shop?category=...) are NOT listed: they are noindex with canonical /shop (shopMetadata), and a sitemap must only list
  // URLs that may be indexed. If the owner decides to index category pages, give them their own route first.

  // The public API does not expose modification dates for collections and pages, so none is claimed.
  try {
    for (const collection of await getCollections(REVALIDATE)) {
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
      const page = await getStaticPage(slug, REVALIDATE);
      if (page.isPublished === false) continue;
      entries.push({ url: `${SITE_URL}/pages/${slug}`, changeFrequency: "monthly", priority: 0.4 });
    } catch {
      // missing page: not listed
    }
  }
  return entries;
}

/**
 * The products of one child sitemap (page numbers start at 1). Products are read oldest first, so a new product lands in the last
 * file and the earlier files keep their content. A failed request throws: a half-empty product sitemap must not be served as complete.
 */
export async function productSitemapUrls(page: number): Promise<SitemapUrl[]> {
  const entries: SitemapUrl[] = [];
  const first = (page - 1) * API_PAGES_PER_SITEMAP + 1;
  for (let apiPage = first; apiPage < first + API_PAGES_PER_SITEMAP; apiPage++) {
    const res = await getProducts(
      { page: apiPage, limit: API_PAGE_SIZE, sortBy: "createdAt", sortOrder: "asc" },
      REVALIDATE,
    );
    for (const product of res.data) {
      entries.push({
        url: `${SITE_URL}/product/${encodeURIComponent(product.slug)}`,
        lastModified: toLastmod(product.updatedAt),
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
    if (apiPage >= (res.meta?.totalPages ?? 1)) break;
  }
  return entries;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const XMLNS = "http://www.sitemaps.org/schemas/sitemap/0.9";

export function renderUrlset(urls: SitemapUrl[]): string {
  const body = urls
    .map(
      (u) =>
        `<url><loc>${esc(u.url)}</loc>${u.lastModified ? `<lastmod>${u.lastModified}</lastmod>` : ""}` +
        `<changefreq>${u.changeFrequency}</changefreq><priority>${u.priority}</priority></url>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="${XMLNS}">${body}</urlset>\n`;
}

/** The index: the fixed pages file first, then one file per page of products. */
export function renderSitemapIndex(productFiles: number): string {
  const files = [STATIC_SITEMAP_FILE, ...Array.from({ length: productFiles }, (_, i) => productSitemapFile(i + 1))];
  const body = files.map((f) => `<sitemap><loc>${esc(`${SITE_URL}/sitemap/${f}`)}</loc></sitemap>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="${XMLNS}">${body}</sitemapindex>\n`;
}
