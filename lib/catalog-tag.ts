/**
 * The data-cache tag every catalog fetch carries (lib/api.ts) and POST /api/revalidate purges.
 * Kept in its own file with no imports: lib/api.ts is bundled for the browser, and importing this from the revalidate handler
 * (which uses node:crypto) pulled a crypto polyfill of ~130 KB gzip into every page. The bundle budget caught it.
 */
export const CATALOG_TAG = "catalog";
