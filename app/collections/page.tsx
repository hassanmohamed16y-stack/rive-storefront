import Link from "next/link";
import { getSettingsOrNull } from "@/lib/settings-safe";
import { ArrowLeft } from "lucide-react";
import { getCollections } from "@/lib/api";
import { COPY } from "@/lib/copy";
import { MaintenancePage } from "@/components/maintenance-page";
import { StoreImage } from "@/components/store-image";
import { pageMetadata } from "@/lib/seo-meta";

export const metadata = pageMetadata({
  title: "التشكيلات",
  description: "تشكيلات RIVÉ الموسمية والمختارة.",
  path: "/collections",
});

export const revalidate = 60;

export default async function CollectionsPage() {
  const settings = await getSettingsOrNull();
  if (settings?.isMaintenanceMode) {
    return <MaintenancePage storeName={settings.storeName} />;
  }

  const collections = await getCollections();

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-10 px-4 sm:px-6 lg:px-8 py-10">
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-rive-border pb-6 text-right">
        <h1 className="text-3xl font-bold text-rive-text sm:text-4xl">{COPY.collectionsPage.title}</h1>
      </div>

      {/* Collections Grid */}
      {collections.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 py-16 text-center rounded-2xl border border-rive-border bg-rive-surface p-8">
          <p className="text-lg font-bold text-rive-text">لا توجد تشكيلات متوفرة حالياً</p>
          <Link
            href="/shop"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-dark"
          >
            تصفح كل المنتجات
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((col) => (
            <Link
              key={col.id}
              href={`/collections/${encodeURIComponent(col.slug)}`}
              className="group flex flex-col overflow-hidden rounded-2xl border border-rive-border bg-rive-surface transition-all duration-200 hover:shadow-sm"
            >
              {/* Image */}
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-rive-surface-2">
                {col.imageUrl ? (
                  <StoreImage
                    src={col.imageUrl}
                    alt={col.name}
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center bg-rive-surface-2 text-rive-text-soft/40 text-sm font-medium">
                    {col.name}
                  </div>
                )}

                {col.productCount !== undefined && (
                  <span className="absolute top-3 start-3 rounded-full bg-white/90 backdrop-blur-xs px-3 py-1 text-xs font-bold text-primary shadow-2xs">
                    {COPY.collectionsPage.productCount(col.productCount)}
                  </span>
                )}
              </div>

              {/* Body */}
              <div className="flex flex-1 flex-col justify-between p-6">
                <div className="flex flex-col gap-2">
                  <h2 className="text-xl font-bold text-rive-text group-hover:text-primary transition-colors">
                    {col.name}
                  </h2>
                  {col.description && (
                    <p className="text-sm text-rive-text-soft leading-relaxed line-clamp-2">{col.description}</p>
                  )}
                </div>

                <div className="mt-6 pt-4 border-t border-rive-border/60">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-primary group-hover:text-primary-dark transition-colors">
                    <span>استكشاف التشكيلة</span>
                    <ArrowLeft className="h-4 w-4" />
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
