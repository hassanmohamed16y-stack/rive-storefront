import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/seo";

/**
 * P3-7 / S4-8: one place that builds a page's title, description and canonical URL, so every route has its own
 * (a shared title makes pages indistinguishable in search once indexing is switched on).
 * `noindex` is for private or filtered pages; the global pre-launch lock in lib/seo.ts stays in force.
 */
export function pageMetadata(opts: { title: string; description?: string; path: string; noindex?: boolean }): Metadata {
  return {
    title: `${opts.title} | ${SITE_NAME}`,
    ...(opts.description ? { description: opts.description } : {}),
    alternates: { canonical: opts.path },
    ...(opts.noindex ? { robots: { index: false, follow: false } } : {}),
  };
}
