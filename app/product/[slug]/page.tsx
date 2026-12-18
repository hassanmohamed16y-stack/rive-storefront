import { breadcrumbJsonLd, productJsonLd, shareDescription } from "@/lib/product-seo";
import { getSettingsOrNull } from "@/lib/settings-safe";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ApiError, getProduct, getProductRedirect, getProducts } from "@/lib/api";
import { COPY } from "@/lib/copy";
import { MaintenancePage } from "@/components/maintenance-page";
import { ProductCard } from "@/components/product-card";
import { ProductDetails } from "@/components/product-details";
import { firstPlainLine, loadOptionalPage, loadPublishedSlugs } from "@/lib/page-lines";
import { staticParamsUnlessNonce } from "@/lib/csp";

export const revalidate = 60;

// An empty list opts the route into on-demand ISR: the page is rendered on the first visit and then served
// from the cache until `revalidate` runs out. Without this export Next renders the page on every request
// (STORE-PERF-01), whatever `revalidate` says.
export const generateStaticParams = staticParamsUnlessNonce;

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const product = await getProduct(slug);
    const primaryImage = product.images.find((img) => img.isPrimary) || product.images[0];

    const description = shareDescription(product.shortDescription || product.description);
    const url = `/product/${encodeURIComponent(product.slug)}`;
    return {
      title: `${product.name} | RIVÉ`,
      description,
      alternates: { canonical: url },
      openGraph: {
        type: "website",
        locale: "ar_EG",
        siteName: "RIVÉ",
        url,
        title: product.name,
        description,
        // No photo yet → the store's default share picture is used.
        ...(primaryImage ? { images: [{ url: primaryImage.url, alt: primaryImage.altText || product.name }] } : {}),
      },
      twitter: {
        card: "summary_large_image",
        title: product.name,
        description,
        ...(primaryImage ? { images: [primaryImage.url] } : {}),
      },
    };
  } catch {
    return {
      title: "المنتج غير موجود | RIVÉ",
    };
  }
}

export default async function ProductPage({ params }: ProductPageProps) {
  const settings = await getSettingsOrNull();
  if (settings?.isMaintenanceMode) {
    return <MaintenancePage storeName={settings.storeName} />;
  }

  const { slug } = await params;

  let product;
  try {
    product = await getProduct(slug);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      // A6: a renamed product keeps its old link alive (permanent redirect to the current slug); anything else is a real 404.
      const current = await getProductRedirect(slug);
      if (current) permanentRedirect(`/product/${encodeURIComponent(current)}`);
      notFound();
    }
    throw error;
  }

  // The owner's size guide and discreet-packaging line; each one is simply absent when not written.
  const [sizeGuide, packaging, policyPages] = await Promise.all([
    loadOptionalPage("size-guide"),
    loadOptionalPage("discreet-packaging"),
    loadPublishedSlugs(["return-policy", "faq"]),
  ]);
  const sizeGuideAvailable = Boolean(sizeGuide && firstPlainLine(sizeGuide.contentAr));
  const packagingNote = firstPlainLine(packaging?.contentAr);

  // Fetch similar products from same category
  let similarProducts: (typeof product)[] = [];
  if (product.category?.slug) {
    try {
      const res = await getProducts({
        category: product.category.slug,
        limit: 5,
      });
      similarProducts = res.data.filter((p) => p.id !== product.id && p.slug !== product.slug).slice(0, 4);
    } catch {
      similarProducts = [];
    }
  }

  return (
    <main className="flex flex-col gap-12 pb-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(productJsonLd(product)).replace(/</g, "\\u003c"),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbJsonLd(product)).replace(/</g, "\\u003c"),
        }}
      />
      <ProductDetails
        product={product}
        whatsappNumber={settings?.whatsappNumber}
        codEnabled={settings?.codEnabled === true}
        sizeGuideAvailable={sizeGuideAvailable}
        packagingNote={packagingNote}
        hasReturnPolicy={policyPages.includes("return-policy")}
        hasFaq={policyPages.includes("faq")}
      />

      {/* Similar Products Section */}
      {similarProducts.length > 0 && (
        <section
          aria-label="منتجات مشابهة"
          className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 w-full pt-8 border-t border-rive-border"
        >
          <div className="flex flex-col gap-6">
            <h2 className="font-display text-3xl text-rive-ink sm:text-4xl">
              {COPY.productDetails.similarProductsEyebrow}
            </h2>

            <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
              {similarProducts.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
