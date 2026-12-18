import { CATALOG_TAG } from "./catalog-tag";
import { trustedPaymentRedirect } from "@/lib/payment-redirect";
import { safeHttpUrl, safeLinkTarget } from "@/lib/safe-url";
import type {
  Banner,
  Category,
  CheckoutSession,
  Collection,
  CouponValidationResult,
  CreatedOrder,
  CreateOrderBody,
  GetProductsParams,
  OrderDetails,
  Paginated,
  Product,
  ProductVariant,
  PublicSiteSettings,
  RawProduct,
  RawProductVariant,
  ShippingZone,
  SiteSettings,
  StaticPage,
} from "./types";

const REQUEST_TIMEOUT_MS = 10_000;
const DEFAULT_REVALIDATE_SECONDS = 60;
const MAX_LIMIT = 100;

/** Code of the ApiError thrown when the payment address is not a trusted hosted-checkout address. */
export const PAYMENT_REDIRECT_REJECTED = "PAYMENT_REDIRECT_REJECTED";

/**
 * The query parameters GET /products accepts (rive-backend ListProductsQueryDto). The backend rejects
 * any other parameter with 400, so nothing else is ever sent (N1). The sort values mirror its allowlists.
 */
export const PRODUCT_QUERY_KEYS = [
  "page",
  "limit",
  "category",
  "collection",
  "minPrice",
  "maxPrice",
  "hasDiscount",
  "inStockOnly",
  "isFeatured",
  "search",
  "sortBy",
  "sortOrder",
] as const;
export const PRODUCT_SORT_FIELDS = ["createdAt", "price", "name", "displayOrder"] as const;
export const PRODUCT_SORT_ORDERS = ["asc", "desc"] as const;

/** Error thrown for any failed API request. Never swallowed, never faked. */
export class ApiError extends Error {
  readonly status: number;
  /** Machine-readable code from the backend (e.g. CARD_PAYMENT_UNAVAILABLE), when it sent one. */
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions {
  revalidate?: number;
  /** Do not keep the answer in the server data cache (unbounded, visitor-chosen URLs such as searches). */
  noStore?: boolean;
  query?: Record<string, string | number | boolean | undefined | null>;
}

export function getBaseUrl(): string {
  // On the server (page rendering) talk to the backend directly inside Docker
  // instead of going out to the internet and back through the proxy.
  const internal = typeof window === "undefined" ? process.env.API_INTERNAL_URL : undefined;
  const base = internal || process.env.NEXT_PUBLIC_API_URL;
  if (!base) {
    throw new Error("NEXT_PUBLIC_API_URL is not set");
  }
  return `${base.replace(/\/+$/, "")}/api/v1`;
}

export function buildQueryString(query: Record<string, string | number | boolean | undefined | null>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

async function request<T>(
  path: string,
  { revalidate = DEFAULT_REVALIDATE_SECONDS, query = {}, noStore = false }: RequestOptions = {},
): Promise<T> {
  const url = `${getBaseUrl()}${path}${buildQueryString(query)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      signal: controller.signal,
      ...(noStore ? { cache: "no-store" as const } : { next: { revalidate, tags: [CATALOG_TAG] } }),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiError(408, `Request to ${path} timed out after 10s`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    let message = `Request to ${path} failed with status ${response.status}`;
    try {
      const body: unknown = await response.json();
      if (
        typeof body === "object" &&
        body !== null &&
        "message" in body &&
        typeof (body as { message: unknown }).message === "string"
      ) {
        message = (body as { message: string }).message;
      }
    } catch {
      // Response body is not JSON; keep the default message.
    }
    throw new ApiError(response.status, message);
  }

  return (await response.json()) as T;
}

export function mapProductVariant(raw: RawProductVariant): ProductVariant {
  return {
    id: raw.id,
    sku: raw.sku,
    colorHex: raw.color,
    // "Free size" means one size fits all: shown as «مقاس واحد», not as a size button.
    size: raw.size && raw.size !== "FREE_SIZE" ? raw.size : null,
    price: raw.price,
    stock: raw.stock,
    isAvailable: raw.stock > 0,
  };
}

export function mapProduct(raw: RawProduct): Product {
  const name = raw.titleAr || (raw as unknown as { name?: string }).name || "";
  const description = raw.descriptionAr || (raw as unknown as { description?: string }).description || "";
  const shortDescription = raw.shortDescription ?? "";

  const variants = Array.isArray(raw.variants)
    ? raw.variants.map((v) => ("colorHex" in v ? (v as unknown as ProductVariant) : mapProductVariant(v)))
    : [];

  return {
    id: raw.id,
    name,
    slug: raw.slug,
    price: raw.price,
    compareAtPrice: raw.compareAtPrice,
    shortDescription,
    description,
    category: raw.category,
    images: raw.images || [],
    variants,
    ...(typeof raw.updatedAt === "string" && raw.updatedAt ? { updatedAt: raw.updatedAt } : {}),
  };
}

export async function getProducts(params: GetProductsParams = {}, revalidate?: number): Promise<Paginated<Product>> {
  if (params.limit !== undefined && (params.limit < 1 || params.limit > MAX_LIMIT)) {
    throw new ApiError(400, `limit must be between 1 and ${MAX_LIMIT}`);
  }

  if (params.sortBy !== undefined && !(PRODUCT_SORT_FIELDS as readonly string[]).includes(params.sortBy)) {
    throw new ApiError(400, `sortBy must be one of: ${PRODUCT_SORT_FIELDS.join(", ")}`);
  }
  if (params.sortOrder !== undefined && !(PRODUCT_SORT_ORDERS as readonly string[]).includes(params.sortOrder)) {
    throw new ApiError(400, `sortOrder must be one of: ${PRODUCT_SORT_ORDERS.join(", ")}`);
  }
  if (params.sortOrder !== undefined && params.sortBy === undefined) {
    // The backend requires a field whenever a direction is given.
    throw new ApiError(400, "sortOrder needs sortBy");
  }

  const allowedParams: GetProductsParams = {
    page: params.page,
    limit: params.limit,
    category: params.category,
    collection: params.collection,
    minPrice: params.minPrice,
    maxPrice: params.maxPrice,
    hasDiscount: params.hasDiscount || undefined,
    inStockOnly: params.inStockOnly || undefined,
    isFeatured: params.isFeatured,
    search: params.search,
    sortBy: params.sortBy,
    sortOrder: params.sortOrder,
  };

  const res = await request<Paginated<RawProduct>>("/products", {
    revalidate,
    // P3-7 / S4-10: every distinct search string would otherwise add an entry to the data cache.
    noStore: Boolean(params.search),
    query: allowedParams as Record<string, string | number | boolean | undefined | null>,
  });

  return {
    ...res,
    data: res.data.map(mapProduct),
  };
}

export async function getProduct(slug: string, revalidate?: number): Promise<Product> {
  const raw = await request<RawProduct>(`/products/${encodeURIComponent(slug)}`, {
    revalidate,
  });
  return mapProduct(raw);
}

/** A6: the current slug of a renamed product, or null when the slug is simply unknown (or the product is not public). */
export async function getProductRedirect(slug: string): Promise<string | null> {
  try {
    const res = await request<{ slug?: unknown }>(`/products/redirect/${encodeURIComponent(slug)}`, {
      revalidate: 300,
    });
    return typeof res?.slug === "string" && res.slug && res.slug !== slug ? res.slug : null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

function normalizeListResponse<T>(body: unknown, path: string): T[] {
  if (Array.isArray(body)) {
    return body as T[];
  }
  if (typeof body === "object" && body !== null && "data" in body && Array.isArray((body as { data: unknown }).data)) {
    return (body as { data: T[] }).data;
  }
  throw new ApiError(502, `Unexpected response shape from ${path}`);
}

export async function getCategories(revalidate?: number): Promise<Category[]> {
  const path = "/categories";
  const body = await request<unknown>(path, { revalidate });
  return normalizeListResponse<Category>(body, path);
}

export async function getCollections(revalidate?: number): Promise<Collection[]> {
  const path = "/collections";
  const body = await request<unknown>(path, { revalidate });
  const collections = normalizeListResponse<Collection>(body, path);
  return collections.map((col) => {
    if (col.products && Array.isArray(col.products)) {
      return {
        ...col,
        products: col.products.map((p) => mapProduct(p as unknown as RawProduct)),
      };
    }
    return col;
  });
}

export async function getCollection(slug: string, revalidate?: number): Promise<Collection> {
  const col = await request<Collection>(`/collections/${encodeURIComponent(slug)}`, {
    revalidate,
  });
  if (col.products && Array.isArray(col.products)) {
    return {
      ...col,
      products: col.products.map((p) => mapProduct(p as unknown as RawProduct)),
    };
  }
  return col;
}

export async function getBanners(revalidate?: number): Promise<Banner[]> {
  const path = "/banners";
  const body = await request<unknown>(path, { revalidate });
  // linkUrl becomes an <a href> on the home hero: drop anything that is not an http(s) URL or a store path.
  return normalizeListResponse<Banner>(body, path).map((banner) =>
    "linkUrl" in banner ? { ...banner, linkUrl: safeLinkTarget(banner.linkUrl) } : banner,
  );
}

/**
 * The social links are rendered as <a href> in the footer and on /contact: only http(s) addresses get
 * through (a stored javascript: / data: value becomes null). Keys the response does not have stay absent.
 */
function sanitizeSocialLinks<T extends object>(settings: T): T {
  const out = { ...settings } as Record<string, unknown>;
  for (const key of ["instagramUrl", "facebookUrl", "tiktokUrl"]) {
    if (key in out) out[key] = safeHttpUrl(out[key] as string | null | undefined);
  }
  return out as T;
}

export async function getSiteSettings(revalidate?: number): Promise<SiteSettings> {
  return sanitizeSocialLinks(await request<SiteSettings>("/settings/site/public", { revalidate }));
}

/** GET /static-pages/:slug (public). Throws ApiError(404) if missing or unpublished. */
export async function getStaticPage(slug: string, revalidate?: number): Promise<StaticPage> {
  return request<StaticPage>(`/static-pages/${encodeURIComponent(slug)}`, {
    revalidate,
  });
}

export async function getShippingZones(revalidate?: number): Promise<ShippingZone[]> {
  const path = "/shipping-zones";
  const body = await request<unknown>(path, { revalidate });
  return normalizeListResponse<ShippingZone>(body, path);
}

/** The same-origin gateway for everything that needs a guest order access token (F-06; see lib/guest-proxy.ts). */
export const GUEST_API_PATH = "/api/guest";
export const GUEST_REQUESTED_WITH_HEADER = "X-Requested-With";
export const GUEST_REQUESTED_WITH_VALUE = "rive-store";

interface MutationOptions {
  method?: "GET" | "POST";
  body?: unknown;
  headers?: Record<string, string>;
  /** Send through the storefront's own /api/guest gateway (the access token stays in an HttpOnly cookie). */
  guest?: boolean;
}

/**
 * Uncached request used by client components (checkout, order tracking).
 * Goes straight from the browser to the backend via NEXT_PUBLIC_API_URL.
 */
async function clientRequest<T>(
  path: string,
  { method = "GET", body, headers = {}, guest = false }: MutationOptions = {},
): Promise<T> {
  const url = guest ? `${GUEST_API_PATH}${path}` : `${getBaseUrl()}${path}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      signal: controller.signal,
      cache: "no-store",
      ...(guest ? { credentials: "same-origin" as const } : {}),
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(guest ? { [GUEST_REQUESTED_WITH_HEADER]: GUEST_REQUESTED_WITH_VALUE } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiError(408, `Request to ${path} timed out after 10s`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    let message = `Request to ${path} failed with status ${response.status}`;
    let code: string | undefined;
    try {
      const errorBody: unknown = await response.json();
      if (typeof errorBody === "object" && errorBody !== null && "message" in errorBody) {
        const raw = (errorBody as { message: unknown }).message;
        if (typeof raw === "string") {
          message = raw;
        } else if (Array.isArray(raw) && raw.every((m) => typeof m === "string")) {
          message = raw.join("، ");
        }
      }
      if (typeof errorBody === "object" && errorBody !== null && "code" in errorBody) {
        const rawCode = (errorBody as { code: unknown }).code;
        if (typeof rawCode === "string") code = rawCode;
      }
    } catch {
      // Response body is not JSON; keep the default message.
    }
    throw new ApiError(response.status, message, code);
  }

  return (await response.json()) as T;
}

/** GET /settings/site/public — includes COD configuration. */
export async function getPublicSiteSettings(revalidate?: number): Promise<PublicSiteSettings> {
  return sanitizeSocialLinks(await request<PublicSiteSettings>("/settings/site/public", { revalidate }));
}

/** POST /coupons/validate. `subtotal` is in pounds (EGP), not piasters. */
export async function validateCoupon(code: string, subtotal: number): Promise<CouponValidationResult> {
  return clientRequest<CouponValidationResult>("/coupons/validate", {
    method: "POST",
    body: { code, subtotal },
  });
}

/** POST /orders. Prices are computed server-side only. */
export async function createOrder(body: CreateOrderBody): Promise<CreatedOrder> {
  // RIV-REV-090: make sure this browser already has its opaque session cookie BEFORE the order is sent, so two orders placed at the same
  // moment (two tabs) are appended to the SAME server-side session instead of each minting its own. Best effort: if it fails the
  // order route issues the cookie itself.
  await clientRequest("/session/ensure", { method: "POST", body: {}, guest: true }).catch(() => undefined);
  // Through the gateway: the access token is stored server-side under that session and is never returned (F-06).
  return clientRequest<CreatedOrder>("/orders", { method: "POST", body, guest: true });
}

/**
 * POST /payments/create-checkout-session for a guest order.
 * The backend returns the Paymob page as `url` (older builds: `redirectUrl`). Without a usable
 * https link this throws, so callers take their "payment failed" path instead of navigating to
 * "undefined".
 */
export async function createCheckoutSession(orderId: string): Promise<CheckoutSession> {
  const raw = await clientRequest<Partial<CheckoutSession> & { url?: string }>("/payments/create-checkout-session", {
    method: "POST",
    body: { orderId },
    guest: true,
  });
  // S7: only the hosted checkout address the backend itself builds is trusted (lib/payment-redirect.ts).
  const redirectUrl = trustedPaymentRedirect(raw?.url ?? raw?.redirectUrl);
  if (redirectUrl === null) {
    throw new ApiError(502, "لم يتم استلام رابط دفع موثوق من الخادم.", PAYMENT_REDIRECT_REJECTED);
  }
  return { ...raw, redirectUrl };
}

/** GET /orders/:orderNumber for a guest order. */
export async function getOrder(orderNumber: string): Promise<OrderDetails> {
  return clientRequest<OrderDetails>(`/orders/${encodeURIComponent(orderNumber)}`, { guest: true });
}

/** Whether THIS browser holds access to the order (presence only: the token itself is never readable by scripts). */
export async function hasGuestAccess(orderNumber: string): Promise<boolean> {
  try {
    const r = await clientRequest<{ hasAccess?: unknown }>(`/access?orderNumber=${encodeURIComponent(orderNumber)}`, {
      guest: true,
    });
    return r.hasAccess === true;
  } catch {
    return false;
  }
}

export type LegacyImportVerdict = "imported" | "rejected" | "dropped" | "deferred";

/**
 * One-time move of tokens an older build kept in localStorage into the HttpOnly cookie. Each entry comes back with its OWN verdict
 * (never a token): "deferred" means nothing was decided (rate limit, server error, timeout) and the browser must keep that token.
 */
export async function importLegacyGuestTokens(
  entries: Array<{ orderNumber: string; token: string }>,
): Promise<Array<{ orderNumber: string; status: LegacyImportVerdict }>> {
  const r = await clientRequest<{ results?: unknown }>("/session/import", {
    method: "POST",
    body: { entries },
    guest: true,
  });
  if (!Array.isArray(r.results)) throw new ApiError(502, "Unreadable import answer");
  const verdicts = ["imported", "rejected", "dropped", "deferred"];
  return (r.results as Array<{ orderNumber?: unknown; status?: unknown }>).map((x) => ({
    orderNumber: typeof x.orderNumber === "string" ? x.orderNumber : "",
    status:
      typeof x.status === "string" && verdicts.includes(x.status) ? (x.status as LegacyImportVerdict) : "deferred",
  }));
}

/** Forget the access this browser holds: one order, or all of them. Sends and returns no token. */
export async function forgetGuestAccess(orderNumber?: string): Promise<{ cleared: number; remaining: number }> {
  const r = await clientRequest<{ cleared?: unknown; remaining?: unknown }>("/session/clear", {
    method: "POST",
    body: orderNumber ? { orderNumber } : {},
    guest: true,
  });
  return { cleared: Number(r.cleared) || 0, remaining: Number(r.remaining) || 0 };
}

/** POST /orders/:orderNumber/cancel. Only succeeds for PENDING orders. */
export async function cancelOrder(orderNumber: string): Promise<OrderDetails> {
  return clientRequest<OrderDetails>(`/orders/${encodeURIComponent(orderNumber)}/cancel`, {
    method: "POST",
    guest: true,
  });
}

/** POST /orders/track to track order by orderNumber and phone. */
export async function trackOrder(orderNumber: string, phone: string): Promise<OrderDetails> {
  const trimmedPhone = typeof phone === "string" ? phone.trim() : "";
  const trimmedOrder = typeof orderNumber === "string" ? orderNumber.trim() : "";
  // The backend refuses an empty phone (400). Never send the request just to be refused (S4).
  if (!trimmedPhone || !trimmedOrder) {
    throw new ApiError(400, "Order number and phone are required to track an order", "PHONE_REQUIRED");
  }
  return clientRequest<OrderDetails>("/orders/track", {
    method: "POST",
    body: { orderNumber: trimmedOrder, phone: trimmedPhone },
  });
}

/**
 * POST /orders/:orderNumber/payment-proof — the transfer screenshot (multipart).
 * Longer timeout than other calls: phones on slow networks upload a photo.
 */
export async function uploadPaymentProof(
  orderNumber: string,
  file: Blob,
  fileName = "transfer.jpg",
): Promise<{ paymentProofUrl: string; paymentProofAt: string }> {
  const form = new FormData();
  form.append("file", file, fileName);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  let response: Response;
  try {
    response = await fetch(`${GUEST_API_PATH}/orders/${encodeURIComponent(orderNumber)}/payment-proof`, {
      method: "POST",
      body: form,
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
      headers: { [GUEST_REQUESTED_WITH_HEADER]: GUEST_REQUESTED_WITH_VALUE },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiError(408, "Upload timed out");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) {
    let message = `Upload failed with status ${response.status}`;
    try {
      const body = (await response.json()) as { message?: unknown; error?: unknown };
      const raw = body.message ?? body.error;
      if (typeof raw === "string") message = raw;
    } catch {
      // keep default
    }
    throw new ApiError(response.status, message);
  }
  return (await response.json()) as { paymentProofUrl: string; paymentProofAt: string };
}
