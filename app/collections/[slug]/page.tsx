import type { Metadata } from "next";
import { getSettingsOrNull } from "@/lib/settings-safe";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiError, getCollection } from "@/lib/api";
import { COPY } from "@/lib/copy";
import { MaintenancePage } from "@/components/maintenance-page";
import { ProductCard } from "@/components/product-card";
import { staticParamsUnlessNonce } from "@/lib/csp";

export const revalidate = 60;

// An empty list opts the route into on-demand ISR: the page is rendered on the first visit and then served
// from the cache until `revalidate` runs out. Without this export Next renders the page on every request
// (STORE-PERF-01), whatever `revalidate` says.
export const generateStaticParams = staticParamsUnlessNonce;

interface CollectionDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: CollectionDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const collection = await getCollection(slug);
    return {
      title: `${collection.name} | RIVÉ`,
      description: collection.description || COPY.collectionsPage.title,
    };
  } catch {
    return {
      title: "التشكيلة غير موجودة | RIVÉ",
    };
  }
}

export default async function CollectionDetailPage({ params }: CollectionDetailPageProps) {
  const settings = await getSettingsOrNull();
  if (settings?.isMaintenanceMode) {
    return <MaintenancePage storeName={settings.storeName} />;
  }

  const { slug } = await params;

  let collection;
  try {
    collection = await getCollection(slug);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      notFound();
    }
    throw error;
  }

  const products = collection.products || [];

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-10 px-4 sm:px-6 lg:px-8 py-10">
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-rive-border pb-6 text-right">
        <span className="text-xs font-semibold text-primary uppercase tracking-wider">تشكيلة حصرية</span>
        <h1 className="text-3xl font-bold text-rive-text sm:text-4xl">{collection.name}</h1>
        {collection.description && (
          <p className="text-sm text-rive-text-soft max-w-2xl leading-relaxed mt-1">{collection.description}</p>
        )}
      </div>

      {/* Products Grid */}
      {products.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 py-16 text-center rounded-2xl border border-rive-border bg-rive-surface p-8">
          <p className="text-lg font-bold text-rive-text">لا توجد منتجات في هذه التشكيلة حالياً</p>
          <Link
            href="/shop"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-dark"
          >
            تصفح كافة المنتجات
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} headingLevel={2} />
          ))}
        </div>
      )}
    </main>
  );
}
