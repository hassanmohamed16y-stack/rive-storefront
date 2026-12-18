import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiError, getStaticPage } from "@/lib/api";
import { renderPageHtml } from "@/lib/page-html";
import type { StaticPage } from "@/lib/types";
import { staticParamsUnlessNonce } from "@/lib/csp";

export const revalidate = 300;

// An empty list opts the route into on-demand ISR: the page is rendered on the first visit and then served
// from the cache until `revalidate` runs out. Without this export Next renders the page on every request
// (STORE-PERF-01), whatever `revalidate` says.
export const generateStaticParams = staticParamsUnlessNonce;

/** Only these slugs are served from the backend's static pages. */
export const ALLOWED_PAGE_SLUGS = [
  "return-policy",
  "faq",
  "terms",
  "about-us",
  "size-guide",
  "privacy",
  "discreet-packaging",
];

/**
 * Pages the owner has not written yet show a designed "coming soon" state instead of a 404 (E3). No policy text is invented here:
 * the owner writes the real page in the dashboard. Slugs not listed here (terms, about-us) still answer 404 when missing.
 */
export const COMING_SOON_PAGES: Record<string, string> = {
  faq: "الأسئلة الشائعة",
  "return-policy": "سياسة الاستبدال والاسترجاع",
  "size-guide": "دليل المقاسات",
  "discreet-packaging": "التغليف الخصوصي",
};

interface PageProps {
  params: Promise<{ slug: string }>;
}

async function loadPage(slug: string): Promise<StaticPage | null> {
  if (!ALLOWED_PAGE_SLUGS.includes(slug)) return null;
  try {
    const page = await getStaticPage(slug);
    return page.isPublished === false ? null : page;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = await loadPage(slug).catch(() => null);
  if (!page) {
    if (slug === "privacy") return { title: "سياسة الخصوصية | RIVÉ", robots: { index: false } };
    if (COMING_SOON_PAGES[slug]) return { title: `${COMING_SOON_PAGES[slug]} | RIVÉ`, robots: { index: false } };
    return {};
  }
  return {
    title: `${page.seoTitle || page.titleAr} | RIVÉ`,
    description: page.seoDescription || undefined,
  };
}

function PolicyPending({ title = "سياسة الخصوصية" }: { title?: string }) {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-12 sm:px-6 lg:px-8" data-testid="page-coming-soon">
      <h1 className="text-2xl font-bold text-rive-text sm:text-3xl">{title}</h1>
      <p className="rounded-2xl border border-rive-border bg-rive-surface p-6 text-sm leading-loose text-rive-text sm:p-8 sm:text-base">
        {title === "سياسة الخصوصية"
          ? "سياسة الخصوصية قيد الإعداد وستُنشر هنا قريبًا. للاستفسار تواصل معنا عبر واتساب."
          : "هذه الصفحة قيد الإعداد وستُنشر هنا قريبًا. للاستفسار تواصل معنا عبر واتساب."}
      </p>
      <Link
        href="/shop"
        className="inline-flex min-h-[44px] w-fit items-center justify-center rounded-xl border border-rive-border px-6 text-sm font-semibold text-primary transition-colors hover:bg-rive-surface-2"
      >
        العودة للمتجر
      </Link>
    </main>
  );
}

export default async function StaticPageRoute({ params }: PageProps) {
  const { slug } = await params;
  const page = await loadPage(slug);
  if (!page) {
    // P3-7 / S4-3: the cookie banner and the footer link here, so it must not be a 404 before the owner has written
    // the policy. No policy text is invented: the owner writes it in the dashboard (slug "privacy").
    if (slug === "privacy") return <PolicyPending />;
    if (COMING_SOON_PAGES[slug]) return <PolicyPending title={COMING_SOON_PAGES[slug]} />;
    notFound();
  }

  // P3-7 / S4-2: the owner writes HTML in the dashboard; it is sanitized on the server with an allow-list.
  const html = renderPageHtml(page.contentAr);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-bold text-rive-text sm:text-3xl">{page.titleAr}</h1>
      <article
        className="flex flex-col gap-4 rounded-2xl border border-rive-border bg-rive-surface p-6 text-sm leading-loose text-rive-text sm:p-8 sm:text-base [&_a]:text-primary [&_a]:underline [&_blockquote]:border-s-4 [&_blockquote]:border-rive-border [&_blockquote]:ps-4 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:text-lg [&_h3]:font-bold [&_ol]:list-decimal [&_ol]:ps-6 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:ps-6"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <Link
        href="/shop"
        className="inline-flex min-h-[44px] w-fit items-center justify-center rounded-xl border border-rive-border px-6 text-sm font-semibold text-primary transition-colors hover:bg-rive-surface-2"
      >
        العودة للمتجر
      </Link>
    </main>
  );
}
