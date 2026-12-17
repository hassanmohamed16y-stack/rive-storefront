import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRODUCT_QUERY_KEYS, PRODUCT_SORT_FIELDS, PRODUCT_SORT_ORDERS, getProducts } from "../api";
import { mapSortParams } from "../../app/shop/page";

/**
 * N1. GET /products accepts only the parameters of the backend's ListProductsQueryDto (anything else is
 * a 400, because the backend forbids unknown query keys). These tests fail if the storefront ever sends
 * another parameter or a sort value the backend does not allow. The lists below are the backend's
 * (rive-backend src/products/product-sort.ts and dto/list-products-query.dto.ts).
 */
const BACKEND_QUERY_KEYS = [
  "page",
  "limit",
  "category",
  "collection",
  "maxPrice",
  "minPrice",
  "hasDiscount",
  "inStockOnly",
  "isFeatured",
  "search",
  "sortBy",
  "sortOrder",
];
const BACKEND_SORT_FIELDS = ["createdAt", "price", "name", "displayOrder"];
const BACKEND_SORT_ORDERS = ["asc", "desc"];

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.com");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  fetchMock.mockImplementation(
    async () => new Response(JSON.stringify({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } })),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const sentQuery = () => Object.fromEntries(new URL(String(fetchMock.mock.calls.at(-1)?.[0])).searchParams.entries());

describe("GET /products contract (N1)", () => {
  it("the storefront's lists are exactly the backend's", () => {
    expect([...PRODUCT_QUERY_KEYS].sort()).toEqual([...BACKEND_QUERY_KEYS].sort());
    expect([...PRODUCT_SORT_FIELDS].sort()).toEqual([...BACKEND_SORT_FIELDS].sort());
    expect([...PRODUCT_SORT_ORDERS].sort()).toEqual([...BACKEND_SORT_ORDERS].sort());
  });

  it.each(["default", "price-asc", "price-desc", "name", "unknown-value", undefined])(
    "every sort choice the shop offers (%s) sends only supported parameters and values",
    async (choice) => {
      await getProducts({ page: 2, limit: 12, category: "dresses", search: "x", ...mapSortParams(choice) });
      const query = sentQuery();
      for (const key of Object.keys(query)) expect(BACKEND_QUERY_KEYS, `unsupported key ${key}`).toContain(key);
      if (query.sortBy) {
        expect(BACKEND_SORT_FIELDS).toContain(query.sortBy);
        expect(BACKEND_SORT_ORDERS).toContain(query.sortOrder);
      } else {
        expect(query.sortOrder).toBeUndefined();
      }
    },
  );

  it("maps the shop's choices to exactly what the backend accepts", () => {
    expect(mapSortParams("price-asc")).toEqual({ sortBy: "price", sortOrder: "asc" });
    expect(mapSortParams("price-desc")).toEqual({ sortBy: "price", sortOrder: "desc" });
    expect(mapSortParams("name")).toEqual({ sortBy: "name", sortOrder: "asc" });
    expect(mapSortParams("anything else")).toEqual({});
  });

  it("a parameter the backend does not know never reaches the request, even if a caller passes it", async () => {
    await getProducts({ page: 1, ...({ orderBy: "price", status: "DRAFT" } as object) });
    expect(Object.keys(sentQuery())).toEqual(["page"]);
  });

  it.each([
    [{ sortBy: "status" }, /sortBy must be one of/],
    [{ sortBy: "price", sortOrder: "ASC" }, /sortOrder must be one of/],
    [{ sortOrder: "asc" }, /sortOrder needs sortBy/],
    [{ limit: 101 }, /limit must be between/],
  ])("%j is refused locally and nothing is sent", async (params, message) => {
    await expect(getProducts(params as never)).rejects.toThrow(message);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
