import {
  STATIC_SITEMAP_FILE,
  countProducts,
  parseProductSitemapFile,
  productSitemapCount,
  productSitemapUrls,
  renderUrlset,
  staticSitemapUrls,
} from "@/lib/sitemap";
import { xmlResponse } from "@/lib/sitemap-response";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });
const unavailable = () =>
  new Response("Sitemap temporarily unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });

/** /sitemap/pages.xml (fixed pages) and /sitemap/products-N.xml (one page of products). */
export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;

  if (file === STATIC_SITEMAP_FILE) {
    return xmlResponse(renderUrlset(await staticSitemapUrls()));
  }

  const page = parseProductSitemapFile(file);
  if (page === null) return notFound();
  try {
    if (page > productSitemapCount(await countProducts())) return notFound();
    return xmlResponse(renderUrlset(await productSitemapUrls(page)));
  } catch {
    return unavailable();
  }
}
