/**
 * D3: what the store tells the backend about ONE page view, only for a visitor who accepted (lib/consent.ts). Category words only:
 * never the address, never query strings, never an id of the visitor, no cookie.
 */
export const PAGE_TYPES = ["home", "category", "collection", "product", "cart", "checkout", "page", "other"] as const;
export type PageType = (typeof PAGE_TYPES)[number];
export const REFERRER_KINDS = ["direct", "internal", "search", "social", "other"] as const;
export type ReferrerKind = (typeof REFERRER_KINDS)[number];

/** The kind of page from the path only (the query string and hash are ignored). */
export function pageTypeOf(pathname: string): PageType {
  const path = (pathname.split(/[?#]/)[0] || "/").toLowerCase();
  if (path === "/" || path === "") return "home";
  const first = path.split("/").filter(Boolean)[0];
  switch (first) {
    case "products":
    case "product":
      return "product";
    case "categories":
    case "category":
      return "category";
    case "collections":
    case "collection":
      return "collection";
    case "cart":
      return "cart";
    case "checkout":
      return "checkout";
    case "pages":
      return "page";
    default:
      return "other";
  }
}

const SEARCH = /(^|\.)(google|bing|yahoo|duckduckgo|yandex|baidu|ecosia)\./i;
const SOCIAL =
  /(^|\.)(facebook|instagram|t|tiktok|twitter|x|youtube|pinterest|snapchat|linkedin|whatsapp|wa)\.(com|me|co|net)$|(^|\.)l\.facebook\.com$|(^|\.)lm\.facebook\.com$/i;

/** A category for where the visitor came from. Only the host of the referrer is looked at, and only to pick a word. */
export function referrerKind(referrer: string | undefined | null, ownHost: string): ReferrerKind {
  const r = (referrer ?? "").trim();
  if (!r) return "direct";
  let host: string;
  try {
    host = new URL(r).hostname.toLowerCase();
  } catch {
    return "other";
  }
  if (host === ownHost.toLowerCase()) return "internal";
  if (SEARCH.test(host)) return "search";
  if (SOCIAL.test(host)) return "social";
  return "other";
}

/** A random id for one page view (the backend counts the same id once). */
export function newViewId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
