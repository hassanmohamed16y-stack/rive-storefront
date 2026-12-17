import Link from "next/link";
import { getSettingsOrNull } from "@/lib/settings-safe";
import { ArrowLeft, Truck, RotateCcw, Sparkles } from "lucide-react";
import { getCategories } from "@/lib/api";
import { COPY } from "@/lib/copy";
import { MaintenancePage } from "@/components/maintenance-page";
import { StoreImage } from "@/components/store-image";
import { pageMetadata } from "@/lib/seo-meta";

export const metadata = pageMetadata({ title: "الفئات", description: "تصفّح فئات RIVÉ.", path: "/categories" });

export const revalidate = 60;

export default async function CategoriesPage() {
  const settings = await getSettingsOrNull();
  if (settings?.isMaintenanceMode) {
    return <MaintenancePage storeName={settings.storeName} />;
  }

  const categories = await getCategories();

  const valuePillars = [
    {
      icon: Truck,
      title: COPY.footer.pillars[0].title,
      description: COPY.footer.pillars[0].description,
    },
    {
      icon: RotateCcw,
      title: COPY.footer.pillars[1].title,
      description: COPY.footer.pillars[1].description,
    },
    {
      icon: Sparkles,
      title: COPY.footer.pillars[2].title,
      description: COPY.footer.pillars[2].description,
    },
  ];

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-12 px-4 sm:px-6 lg:px-8 py-10">
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-rive-border pb-6 text-right">
        <h1 className="text-3xl font-bold text-rive-text sm:text-4xl">{COPY.categoriesPage.title}</h1>
        <p className="text-sm text-rive-text-soft max-w-2xl leading-relaxed">{COPY.categoriesSection.subtitle}</p>
      </div>

      {/* Categories Grid */}
      {categories.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 py-16 text-center rounded-2xl border border-rive-border bg-rive-surface p-8">
          <p className="text-lg font-bold text-rive-text">لا توجد فئات متوفرة حالياً</p>
          <Link
            href="/shop"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-dark"
          >
            تصفح جميع المنتجات
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => {
            const count = cat._count?.products ?? cat.productCount;
            return (
              <div
                key={cat.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-rive-border bg-rive-surface transition-all duration-200 hover:shadow-sm"
              >
                {/* Category Image */}
                {cat.imageUrl && (
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-rive-surface-2">
                    <StoreImage
                      src={cat.imageUrl}
                      alt={cat.name}
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />

                    {count !== undefined && (
                      <span className="absolute top-3 start-3 rounded-full bg-white/90 backdrop-blur-xs px-3 py-1 text-xs font-bold text-primary shadow-2xs">
                        {COPY.categoriesSection.productCount(count)}
                      </span>
                    )}
                  </div>
                )}

                {/* Card Body */}
                <div className="flex flex-1 flex-col justify-between p-6">
                  <div className="flex flex-col gap-2">
                    <h2 className="text-xl font-bold text-rive-text group-hover:text-primary transition-colors">
                      {cat.name}
                    </h2>
                    {cat.description && (
                      <p className="text-sm text-rive-text-soft leading-relaxed line-clamp-2">{cat.description}</p>
                    )}
                    {!cat.imageUrl && count !== undefined && (
                      <span className="text-xs font-semibold text-primary">
                        {COPY.categoriesSection.productCount(count)}
                      </span>
                    )}
                  </div>

                  <div className="mt-6 pt-4 border-t border-rive-border/60">
                    <Link
                      href={`/shop?category=${encodeURIComponent(cat.slug)}`}
                      className="inline-flex w-full min-h-[44px] items-center justify-between rounded-xl border border-rive-border bg-rive-bg px-4 py-2.5 text-sm font-semibold text-primary group-hover:border-primary group-hover:bg-primary group-hover:text-white transition-all"
                    >
                      <span>{COPY.categoriesPage.browseCategory}</span>
                      <ArrowLeft className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Trust Pillars Section Below Grid */}
      <section aria-label="ركائز الثقة" className="mt-8 rounded-2xl border border-rive-border bg-rive-surface p-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          {valuePillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div key={pillar.title} className="flex items-start gap-4 text-right">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Icon className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-rive-text">{pillar.title}</h2>
                  <p className="mt-1 text-sm text-rive-text-soft leading-relaxed">{pillar.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
