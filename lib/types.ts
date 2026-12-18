/**
 * TypeScript types for the RIVÉ storefront API responses.
 * All monetary values are Decimal strings (e.g. "199.99").
 */

export interface ProductImage {
  url: string;
  isPrimary: boolean;
  altText: string | null;
}

export interface RawProductVariant {
  id: string;
  sku: string;
  color: string;
  size: string | null;
  price: string;
  stock: number;
}

export interface ProductVariant {
  id: string;
  sku: string;
  /** The API sends null for a variant created without a colour (the backend allows it). */
  colorHex: string | null;
  size: string | null;
  /** Decimal string */
  price: string;
  stock: number;
  isAvailable: boolean;
}

export interface ProductCategoryRef {
  name: string;
  slug: string;
}

export interface RawProduct {
  id: string;
  /** Last change of the product row (ISO 8601). Used for the sitemap `lastmod`. */
  updatedAt?: string | null;
  titleAr: string;
  titleEn?: string;
  slug: string;
  price: string;
  compareAtPrice: string | null;
  shortDescription?: string | null;
  descriptionAr?: string | null;
  descriptionEn?: string | null;
  category: ProductCategoryRef;
  images: ProductImage[];
  variants: RawProductVariant[];
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  /** Last change of the product (ISO 8601); absent when the API does not send it. */
  updatedAt?: string;
  /** Decimal string */
  price: string;
  /** Decimal string, null when there is no discount */
  compareAtPrice: string | null;
  shortDescription: string;
  description: string;
  category: ProductCategoryRef;
  images: ProductImage[];
  variants: ProductVariant[];
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  isFeatured?: boolean;
  imageUrl?: string | null;
  sortOrder?: number;
  productCount?: number;
  _count?: {
    products: number;
  };
}

export interface Collection {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  productCount?: number;
  products?: Product[];
}

export interface Banner {
  titleAr: string;
  subtitleAr: string | null;
  /** Poster and fallback for the hero video. */
  imageUrl: string;
  /** Landscape looping video for wide screens. */
  videoUrl?: string | null;
  /** Portrait (9:16) looping video for phones. */
  mobileVideoUrl?: string | null;
  linkUrl: string | null;
  sortOrder: number;
}

export interface SiteSettings {
  storeName: string;
  logoUrl: string | null;
  /** Image beside the RIVÉ philosophy story on the home page. */
  brandStoryImageUrl?: string | null;
  phone: string | null;
  whatsappNumber: string | null;
  instagramUrl: string | null;
  facebookUrl: string | null;
  tiktokUrl: string | null;
  isMaintenanceMode: boolean;
  /** Decimal string */
  minimumOrderAmount: string;
  /** Decimal string, null = no threshold */
  freeShippingThreshold: string | null;
  email?: string | null;
  businessHours?: string | null;
  address?: string | null;
}

export interface ShippingZone {
  id: string;
  cityLabel: string;
  /** Decimal string */
  price: string;
  estimatedDays: number;
}

export interface PublicSiteSettings extends SiteSettings {
  codEnabled: boolean;
  /** Decimal string */
  codFee: string;
  /** Decimal string, null = no limit */
  codMaxAmount: string | null;
  /** Card payment shown at checkout (off until a live payment account exists). */
  cardPaymentEnabled?: boolean;
  /**
   * Computed by the backend: the dashboard switch AND the server-side payment gate. Card payment is
   * offered only when this is true; a backend that does not send it means "not available".
   */
  cardPaymentAvailable?: boolean;
  instapayEnabled?: boolean;
  instapayAddress?: string | null;
  vodafoneCashEnabled?: boolean;
  vodafoneCashNumber?: string | null;
  /** Meta Pixel ID from the dashboard; the pixel loads only when set. */
  metaPixelId?: string | null;
}

export interface CouponInfo {
  code: string;
  [key: string]: unknown;
}

export interface CouponValidationResult {
  valid: boolean;
  /** Pounds (EGP), as returned by the backend. */
  discountAmount: number;
  coupon: CouponInfo | null;
}

/** INSTAPAY / VODAFONE_CASH: the customer transfers, uploads a screenshot, the owner confirms. */
export type PaymentMethod = "ONLINE" | "COD" | "INSTAPAY" | "VODAFONE_CASH";

export interface OrderItemInput {
  productVariantId: string;
  quantity: number;
}

export interface CreateOrderBody {
  customerName: string;
  customerEmail?: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPhone: string;
  notes?: string;
  couponCode?: string;
  /** Only present (true) when the customer ticked the marketing consent box. */
  marketingOptIn?: boolean;
  /** Only present (true) when the visitor agreed to ads measurement in the cookie banner. */
  adsConsent?: boolean;
  idempotencyKey: string;
  paymentMethod: PaymentMethod;
  items: OrderItemInput[];
  /** Ad attribution, only sent when NEXT_PUBLIC_SEND_UTM=true (see lib/utm.ts). */
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
}

export interface CreatedOrder {
  id: string;
  orderNumber: string;
  /**
   * True when this browser now holds access to the order (the token itself is stored in an HttpOnly cookie by the
   * storefront's /api/guest gateway and is never part of the answer, F-06).
   */
  hasGuestAccess?: boolean;
  status: OrderStatus;
  /** Decimal string */
  subtotal: string;
  /** Decimal string */
  discount: string;
  /** Decimal string */
  shippingFee: string;
  /** Decimal string */
  codFee: string;
  /** Decimal string */
  totalAmount: string;
  paymentMethod: PaymentMethod;
  items: unknown[];
}

export type OrderStatus =
  "PENDING" | "CONFIRMED" | "PROCESSING" | "PAID" | "SHIPPED" | "DELIVERED" | "CANCELLED" | "REFUNDED" | "EXPIRED";

export interface OrderDetailsItem {
  productName?: string;
  name?: string;
  title?: string;
  quantity: number;
  /** Decimal string */
  unitPrice?: string;
  price?: string;
  totalPrice?: string;
  size?: string | null;
  colorHex?: string | null;
  productVariant?: {
    size?: string | null;
    colorHex?: string | null;
    product?: {
      name?: string;
      slug?: string;
    };
  };
}

export interface OrderDetails {
  id?: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: string;
  paymentMethod: PaymentMethod;
  /** Decimal string */
  subtotal: string;
  /** Decimal string */
  discount: string;
  /** Decimal string */
  shippingFee: string;
  /** Decimal string */
  codFee: string;
  /** Decimal string */
  totalAmount: string;
  customerName?: string;
  shippingCity?: string;
  shippingAddress?: string;
  carrier?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  createdAt?: string;
  /** Transfer orders: screenshot already sent by the customer. */
  paymentProofUrl?: string | null;
  paymentProofAt?: string | null;
  /** Transfer orders: the order is cancelled if no screenshot arrives by then. */
  reservationExpiresAt?: string | null;
  items: OrderDetailsItem[];
}

export interface CheckoutSession {
  redirectUrl: string;
  paymentKey?: string;
  iframeUrl?: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface GetProductsParams {
  search?: string;
  category?: string;
  collection?: string;
  minPrice?: string;
  maxPrice?: string;
  isFeatured?: boolean;
  /** Only products with a real discount (compareAtPrice > price). Applied by the backend before pagination. */
  hasDiscount?: boolean;
  /** Only products with an available variant in stock. Applied by the backend before pagination. */
  inStockOnly?: boolean;
  sortBy?: "createdAt" | "price" | "name" | "displayOrder";
  sortOrder?: "asc" | "desc";
  page?: number;
  limit?: number;
}

export interface StaticPage {
  id: string;
  slug: string;
  titleAr: string;
  titleEn?: string | null;
  contentAr: string;
  contentEn?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  isPublished: boolean;
}
