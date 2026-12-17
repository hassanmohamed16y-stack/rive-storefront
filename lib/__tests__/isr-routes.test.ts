import { describe, expect, it } from "vitest";

/**
 * STORE-PERF-01: in Next 16 a dynamic route WITHOUT generateStaticParams is rendered on every request,
 * whatever `revalidate` says (measured: ~150 req/s on one process vs ~1,070 req/s when cached).
 * Ad campaigns land on these pages, so they must stay cacheable.
 */
describe("cacheable dynamic routes", () => {
  const routes: Array<[string, () => Promise<Record<string, unknown>>, number]> = [
    ["product", () => import("../../app/product/[slug]/page"), 60],
    ["collection", () => import("../../app/collections/[slug]/page"), 60],
    ["static page", () => import("../../app/pages/[slug]/page"), 300],
  ];

  for (const [name, load, seconds] of routes) {
    it(`${name} page opts into on-demand ISR (revalidate ${seconds}s)`, async () => {
      const page = await load();
      expect(page.revalidate).toBe(seconds);
      expect(typeof page.generateStaticParams).toBe("function");
      expect(await (page.generateStaticParams as () => unknown)()).toEqual([]);
    });
  }
});
