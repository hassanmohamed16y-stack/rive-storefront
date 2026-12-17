import Link from "next/link";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo-meta";
import { getSettingsOrNull } from "@/lib/settings-safe";
import { getCategories, getProducts } from "@/lib/api";
import type { GetProductsParams, Product } from "@/lib/types";
import { decimalToCents } from "@/lib/money";
import { COPY } from "@/lib/copy";
import { MaintenancePage } from "@/components/maintenance-page";
import { Pagination } from "@/components/pagination";
import { ProductCard } from "@/components/product-card";
import { ShopFilters } from "@/components/shop-filters";

export const revalidate = 60;

const PAGE_SIZE = 12;
const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/;

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function parsePage(value: string | undefined): number {
  const page = Number.parseInt(value ?? "1", 10);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

export function parsePrice(value: string | undefined): string | undefined {
  return value && PRICE_PATTERN.test(value) ? value : undefined;
}

/**
 * Filter products to include only those with at least one available in-stock variant.
 */
export function filterInStockProducts(products: Product[]): Product[] {
  return products.filter((product) => product.variants.some((variant) => variant.isAvailable && variant.stock > 0));
}

/**
 * Filter products to include only discounted products where compareAtPrice > price.
 */
export function filterDiscountProducts(products: Product[]): Product[] {
  return products.filter(
    (p) => p.compareAtPrice !== null && decimalToCents(p.compareAtPrice) > decimalToCents(p.price),
  );
}

export function mapSortParams(sort: string | undefined): {
  sortBy?: GetProductsParams["sortBy"];
  sortOrder?: GetProductsParams["sortOrder"];
} {
  if (sort === "price-asc") {
    return { sortBy: "price", sortOrder: "asc" };
  }
  if (sort === "price-desc") {
    return { sortBy: "price", sortOrder: "desc" };
  }
  if (sort === "name") {
    return { sortBy: "name", sortOrder: "asc" };
  }
  return {};
}

/**
 * P3-7 / S4-8: /shop itself is indexable; any filtered, sorted, searched or paged variant is a duplicate, so it is
 * noindex and its canonical is /shop.
 */
export function shopMetadata(params: { [key: string]: string | string[] | undefined }): Metadata {
  const base = pageMetadata({ title: "المتجر", description: "تسوّق كل منتجات RIVÉ.", path: "/shop" });
  const variant = ["search", "sort", "page", "minPrice", "maxPrice", "hasDiscount", "inStockOnly", "category"].some(
    (k) => params[k] !== undefined && params[k] !== "",
  );
  return variant ? { ...base, robots: { index: false, follow: true } } : base;
}

export async function generateMetadata({ searchParams }: ShopPageProps): Promise<Metadata> {
  return shopMetadata(await searchParams);
}

interface ShopPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

/** P3-7 / S4-10: a visitor-chosen search string is capped before it reaches the backend. */
const MAX_SEARCH_LENGTH = 100;

export default async function ShopPage({ searchParams }: ShopPageProps) {
  const settings = await getSettingsOrNull();
  if (settings?.isMaintenanceMode) {
    return <MaintenancePage storeName={settings.storeName} />;
  }

  const params = await searchParams;
  const page = parsePage(firstParam(params.page));
  const category = firstParam(params.category);
  const search = firstParam(params.search)?.slice(0, MAX_SEARCH_LENGTH);
  const minPrice = parsePrice(firstParam(params.minPrice));
  const maxPrice = parsePrice(firstParam(params.maxPrice));
  const hasDiscount = firstParam(params.hasDiscount) === "true";
  const inStockOnly = firstParam(params.inStockOnly) === "true";
  const sort = firstParam(params.sort);
  const { sortBy, sortOrder } = mapSortParams(sort);

  const [categories, productsRes] = await Promise.all([
    getCategories(),
    getProducts({
      page,
      limit: PAGE_SIZE,
      category: category || undefined,
      search: search || undefined,
      minPrice,
      maxPrice,
      // Both filters run in the backend BEFORE pagination, so total/pages describe the filtered result
      // and a match on page 3 is not hidden behind an empty first page.
      hasDiscount: hasDiscount || undefined,
      inStockOnly: inStockOnly || undefined,
      sortBy,
      sortOrder,
    }),
  ]);

  const processed = productsRes.data;

  // Reconstruct link searchParams for Pagination
  const linkParams: Record<string, string> = {};
  if (category) linkParams.category = category;
  if (search) linkParams.search = search;
  if (minPrice) linkParams.minPrice = minPrice;
  if (maxPrice) linkParams.maxPrice = maxPrice;
  if (hasDiscount) linkParams.hasDiscount = "true";
  if (inStockOnly) linkParams.inStockOnly = "true";
  if (sort) linkParams.sort = sort;

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-8 px-4 sm:px-6 lg:px-8 py-8">
      <ShopFilters categories={categories} totalProducts={productsRes.meta.total} />

      {processed.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 py-20 text-center rounded-2xl border border-rive-border bg-rive-surface p-8">
          <p className="text-xl font-bold text-rive-text">{COPY.emptyOrError.noMatchingProducts}</p>
          <p className="text-sm text-rive-text-soft max-w-md">{COPY.emptyOrError.noMatchingSubtitle}</p>
          <Link
            href="/shop"
            className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-dark"
          >
            {COPY.shopPage.clearFilters}
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {processed.map((product) => (
              <ProductCard key={product.id} product={product} headingLevel={2} />
            ))}
          </div>
          <Pagination meta={productsRes.meta} searchParams={linkParams} />
        </>
      )}
    </main>
  );
}
