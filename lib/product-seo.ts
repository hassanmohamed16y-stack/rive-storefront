import type { Product } from "@/lib/types";
import { SITE_URL } from "@/lib/seo";

/** One short plain-text line for share cards (WhatsApp cuts long text anyway). */
export function shareDescription(text?: string | null): string | undefined {
  if (!text) return undefined;
  const plain = text
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > 160 ? `${plain.slice(0, 157)}…` : plain;
}

/**
 * Google "rich result" data: name, photos, price and stock, so search results can
 * show the price and "in stock" under the product.
 */
export function productJsonLd(product: Product) {
  const url = `${SITE_URL}/product/${encodeURIComponent(product.slug)}`;
  // Same rule as the product page (a size counts only when it is flagged available AND has stock): Google compares the two.
  const available = product.variants.some((v) => v.isAvailable && v.stock > 0);
  const sku = product.variants[0]?.sku;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: shareDescription(product.shortDescription || product.description),
    // Google requires an image: a product without a photo uses the store's share picture (app/opengraph-image.tsx).
    image: product.images.length ? product.images.map((i) => i.url) : [`${SITE_URL}/opengraph-image`],
    url,
    ...(sku ? { sku } : {}),
    brand: { "@type": "Brand", name: "RIVÉ" },
    ...(product.category?.name ? { category: product.category.name } : {}),
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "EGP",
      price: Number(product.price),
      itemCondition: "https://schema.org/NewCondition",
      availability: available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      seller: { "@type": "Organization", name: "RIVÉ" },
    },
  };
}

/**
 * Breadcrumb trail for search results ("RIVÉ > category > product"), the same trail the page shows.
 * The category link is the shop filter the footer and header already use.
 */
export function breadcrumbJsonLd(product: Product, homeLabel = "الرئيسية") {
  const items = [{ name: homeLabel, url: `${SITE_URL}/` }];
  if (product.category?.slug && product.category?.name) {
    items.push({
      name: product.category.name,
      url: `${SITE_URL}/shop?category=${encodeURIComponent(product.category.slug)}`,
    });
  }
  items.push({ name: product.name, url: `${SITE_URL}/product/${encodeURIComponent(product.slug)}` });
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}
