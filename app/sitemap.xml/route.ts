import { countProducts, productSitemapCount, renderSitemapIndex } from "@/lib/sitemap";
import { xmlResponse } from "@/lib/sitemap-response";

// Built on request and cached for an hour (the product data it reads is cached the same way).
export const dynamic = "force-dynamic";

/** The sitemap index: the fixed pages file and one child file per page of products. */
export async function GET() {
  try {
    return xmlResponse(renderSitemapIndex(productSitemapCount(await countProducts())));
  } catch {
    return new Response("Sitemap temporarily unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
