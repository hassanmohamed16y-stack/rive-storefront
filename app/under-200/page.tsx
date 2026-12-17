import Link from "next/link";
import { getSettingsOrNull } from "@/lib/settings-safe";
import { getProducts } from "@/lib/api";
import { COPY } from "@/lib/copy";
import { MaintenancePage } from "@/components/maintenance-page";
import { Pagination } from "@/components/pagination";
import { ProductCard } from "@/components/product-card";
import { mapSortParams } from "../shop/page";
import { pageMetadata } from "@/lib/seo-meta";

export const metadata = pageMetadata({
  title: "منتجات أقل من 200 ج.م",
  description: "قطع من RIVÉ بأقل من 200 جنيه.",
  path: "/under-200",
});

export const revalidate = 60;

const PAGE_SIZE = 12;

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function parsePage(value: string | undefined): number {
  const page = Number.parseInt(value ?? "1", 10);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

interface Under200PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function Under200Page({ searchParams }: Under200PageProps) {
  const settings = await getSettingsOrNull();
  if (settings?.isMaintenanceMode) {
    return <MaintenancePage storeName={settings.storeName} />;
  }

  const params = await searchParams;
  const page = parsePage(firstParam(params.page));
  const sort = firstParam(params.sort);
  const { sortBy, sortOrder } = mapSortParams(sort);

  const productsRes = await getProducts({
    page,
    limit: PAGE_SIZE,
    maxPrice: "200",
    sortBy,
    sortOrder,
  });

  const products = productsRes.data;
  const linkParams: Record<string, string> = {};
  if (sort) linkParams.sort = sort;

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-8 px-4 sm:px-6 lg:px-8 py-10">
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-rive-border pb-6 text-right">
        <span className="text-xs font-semibold text-primary uppercase tracking-wider">قطع يومية ميسرة</span>
        <h1 className="text-3xl font-bold text-rive-text sm:text-4xl">{COPY.under200Page.title}</h1>
        <p className="text-sm text-rive-text-soft max-w-2xl leading-relaxed">{COPY.under200Page.subtitle}</p>
      </div>

      {products.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 py-20 text-center rounded-2xl border border-rive-border bg-rive-surface p-8">
          <p className="text-xl font-bold text-rive-text">{COPY.under200Page.emptyState}</p>
          <Link
            href="/shop"
            className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-dark"
          >
            {COPY.under200Page.browseAll}
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} headingLevel={2} />
            ))}
          </div>
          <Pagination meta={productsRes.meta} searchParams={linkParams} basePath="/under-200" />
        </>
      )}
    </main>
  );
}
