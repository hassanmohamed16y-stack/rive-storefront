import type { Metadata } from "next";
import Link from "next/link";
import { getBanners, getCategories, getProducts, getPublicSiteSettings } from "@/lib/api";
import type { Category, Product } from "@/lib/types";
import { MaintenancePage } from "@/components/maintenance-page";
import { ProductCard } from "@/components/product-card";
import { StoreImage } from "@/components/store-image";
import { Hero } from "@/components/hero";
import { SectionHeading } from "@/components/section-heading";
import { COPY } from "@/lib/copy";
import { decimalToCents } from "@/lib/money";

export const revalidate = 60;

// P5 (5.3): the home page names itself as canonical (title and description come from the root layout).
export const metadata: Metadata = { alternates: { canonical: "/" } };

function primaryImageUrl(product: Product | undefined): string | null {
  if (!product) return null;
  const img = product.images.find((i) => i.isPrimary) || product.images[0];
  return img?.url ?? null;
}

function CategoryCard({ category }: { category: Category }) {
  return (
    <Link
      href={`/shop?category=${encodeURIComponent(category.slug)}`}
      className="group relative block aspect-[3/4] w-[72%] shrink-0 snap-start overflow-hidden bg-rive-surface-2 sm:w-auto"
    >
      {category.imageUrl && (
        <StoreImage
          src={category.imageUrl}
          alt=""
          sizes="(max-width: 640px) 72vw, 33vw"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 [@media(hover:hover)]:group-hover:scale-[1.03]"
        />
      )}
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 bottom-0 h-1/2 ${
          category.imageUrl ? "bg-gradient-to-t from-rive-ink/70 to-transparent" : ""
        }`}
      />
      <span
        className={`absolute bottom-5 right-5 font-display text-2xl sm:text-3xl ${
          category.imageUrl ? "text-white" : "text-rive-ink"
        }`}
      >
        {category.name}
      </span>
    </Link>
  );
}

function PromoTile({
  href,
  title,
  note,
  imageUrl,
}: {
  href: string;
  title: string;
  note: string;
  imageUrl: string | null;
}) {
  return (
    <Link href={href} className="group relative block aspect-[4/5] overflow-hidden bg-rive-surface-2 sm:aspect-[16/10]">
      {imageUrl && (
        <StoreImage
          src={imageUrl}
          alt=""
          sizes="(max-width: 640px) 50vw, 50vw"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 [@media(hover:hover)]:group-hover:scale-[1.03]"
        />
      )}
      <div aria-hidden="true" className={`absolute inset-0 ${imageUrl ? "bg-rive-ink/30" : ""}`} />
      <div
        className={`absolute bottom-4 right-4 left-4 flex flex-col gap-1 sm:bottom-8 sm:right-8 ${
          imageUrl ? "text-white" : "text-rive-ink"
        }`}
      >
        <span className="font-display text-2xl sm:text-4xl">{title}</span>
        <span className="text-xs font-light opacity-90 sm:text-sm">{note}</span>
      </div>
    </Link>
  );
}

export default async function HomePage() {
  let settings;
  try {
    settings = await getPublicSiteSettings();
  } catch {
    settings = null;
  }

  if (settings?.isMaintenanceMode) {
    return <MaintenancePage storeName={settings.storeName} />;
  }

  const [bannersRes, categoriesRes, newArrivalsRes, allForOffersRes, under200Res, featuredRes] =
    await Promise.allSettled([
      getBanners(),
      getCategories(),
      getProducts({ limit: 8 }),
      getProducts({ limit: 20 }),
      getProducts({ maxPrice: "200", limit: 4 }),
      getProducts({ isFeatured: true, limit: 8 }),
    ]);

  const banners = bannersRes.status === "fulfilled" ? bannersRes.value : [];
  const categories = categoriesRes.status === "fulfilled" ? categoriesRes.value : [];
  const newArrivals = newArrivalsRes.status === "fulfilled" ? newArrivalsRes.value.data : [];
  const allForOffers = allForOffersRes.status === "fulfilled" ? allForOffersRes.value.data : [];
  const offers = allForOffers.filter(
    (p) => p.compareAtPrice !== null && decimalToCents(p.compareAtPrice) > decimalToCents(p.price),
  );
  const under200 = under200Res.status === "fulfilled" ? under200Res.value.data : [];
  const newArrivalIds = new Set(newArrivals.map((p) => p.id));
  const featuredAll = featuredRes.status === "fulfilled" ? featuredRes.value.data : [];
  // Prefer featured pieces that the "new arrivals" row is not already showing.
  const featuredFresh = featuredAll.filter((p) => !newArrivalIds.has(p.id));
  const featured = (featuredFresh.length >= 2 ? featuredFresh : featuredAll).slice(0, 4);

  const heroBanner = banners.length > 0 ? banners[0] : null;
  const storyImage = settings?.brandStoryImageUrl || null;
  const hasPromos = offers.length > 0 || under200.length > 0;

  return (
    <main className="flex flex-col gap-20 pb-20 sm:gap-28">
      <Hero banner={heroBanner} />

      {categories.length > 0 && (
        <section aria-label={COPY.home.categoriesTitle} className="mx-auto w-full max-w-7xl">
          <div className="px-5 sm:px-8">
            <SectionHeading title={COPY.home.categoriesTitle} />
          </div>
          <div className="mt-8 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:grid sm:grid-cols-3 sm:gap-5 sm:overflow-visible sm:px-8">
            {categories.map((cat) => (
              <CategoryCard key={cat.id} category={cat} />
            ))}
          </div>
        </section>
      )}

      {newArrivals.length > 0 && (
        <section aria-label={COPY.home.newArrivalsTitle} className="mx-auto w-full max-w-7xl px-5 sm:px-8">
          <SectionHeading title={COPY.home.newArrivalsTitle} href="/shop" linkLabel={COPY.home.viewAll} />
          <div className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
            {newArrivals.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {hasPromos && (
        <section className="mx-auto grid w-full max-w-7xl grid-cols-2 gap-3 px-5 sm:gap-5 sm:px-8">
          {offers.length > 0 && (
            <PromoTile
              href="/offers"
              title={COPY.home.offersTile.title}
              note={COPY.home.offersTile.note}
              imageUrl={primaryImageUrl(offers[0])}
            />
          )}
          {under200.length > 0 && (
            <PromoTile
              href="/under-200"
              title={COPY.home.under200Tile.title}
              note={COPY.home.under200Tile.note}
              imageUrl={primaryImageUrl(under200[0])}
            />
          )}
        </section>
      )}

      <section aria-label={COPY.philosophySection.title} className="bg-rive-surface">
        <div
          className={`mx-auto grid max-w-7xl items-center gap-10 px-5 py-16 sm:px-8 lg:py-24 ${
            storyImage ? "lg:grid-cols-2 lg:gap-20" : ""
          }`}
        >
          {storyImage && (
            <div className="relative aspect-[4/5] w-full overflow-hidden bg-rive-surface-2">
              <StoreImage
                src={storyImage}
                alt=""
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="absolute inset-0 h-full w-full object-cover"
              />
            </div>
          )}
          <div className={`flex flex-col gap-6 ${storyImage ? "" : "max-w-2xl"}`}>
            <h2 className="font-display text-3xl leading-[1.45] text-rive-ink sm:text-[2.6rem]">
              {COPY.philosophySection.subtitle}
            </h2>
            <p className="text-base font-light leading-8 text-rive-text-soft">{COPY.philosophySection.description}</p>
            <ul className="mt-2 flex flex-col">
              {COPY.philosophySection.pillars.map((pillar) => (
                <li
                  key={pillar.title}
                  className="flex items-baseline justify-between gap-4 border-t border-rive-gold/40 py-4"
                >
                  <span className="text-base text-rive-ink">{pillar.title}</span>
                  <span className="text-sm font-light text-rive-text-soft">{pillar.description}</span>
                </li>
              ))}
            </ul>
            <Link
              href="/about"
              className="w-fit border-b border-rive-gold/60 pb-0.5 text-sm text-rive-text-soft transition-colors hover:border-primary hover:text-primary"
            >
              {COPY.home.storyLink}
            </Link>
          </div>
        </div>
      </section>

      {featured.length > 0 && (
        <section aria-label={COPY.home.featuredTitle} className="mx-auto w-full max-w-7xl px-5 sm:px-8">
          <SectionHeading title={COPY.home.featuredTitle} href="/shop" linkLabel={COPY.home.viewAll} />
          <div className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
            {featured.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
