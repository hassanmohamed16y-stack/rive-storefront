// F-11: the product-list query contract shared with the Backend (contracts/product-list.contract.json; the same file is in
// rive-backend/contracts). Fails when lib/api.ts, the shop sort mapping or either copy of the contract drift.
import { describe, expect, it, vi, afterEach } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { PRODUCT_QUERY_KEYS, PRODUCT_SORT_FIELDS, PRODUCT_SORT_ORDERS, ApiError, getProducts } from "@/lib/api";
import { mapSortParams } from "@/app/shop/page";
import { checkContractPair } from "../../tests-setup/contract-check";

const root = resolve(__dirname, "../..");
const contract = JSON.parse(readFileSync(resolve(root, "contracts/product-list.contract.json"), "utf8")) as {
  queryKeys: string[];
  sortBy: string[];
  sortOrder: string[];
};

describe("product list contract (F-11)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("K-01 the storefront's allowlists equal the contract exactly", () => {
    expect([...PRODUCT_SORT_FIELDS]).toEqual(contract.sortBy);
    expect([...PRODUCT_SORT_ORDERS]).toEqual(contract.sortOrder);
    expect([...PRODUCT_QUERY_KEYS].sort()).toEqual([...contract.queryKeys].sort());
  });

  it("K-02 every sort the shop UI can produce is inside the contract", () => {
    for (const ui of ["price-asc", "price-desc", "name", "newest", "unknown", undefined]) {
      const { sortBy, sortOrder } = mapSortParams(ui);
      if (sortBy !== undefined) expect(contract.sortBy).toContain(sortBy);
      if (sortOrder !== undefined) {
        expect(contract.sortOrder).toContain(sortOrder);
        expect(sortBy).toBeDefined(); // a direction never goes without a field
      }
    }
  });

  it("K-03 every contract field and direction is sent as given; nothing else is added", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test");
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (u: string) => {
        urls.push(String(u));
        return new Response(JSON.stringify({ data: [], meta: { total: 0, page: 1, limit: 10, totalPages: 0 } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    for (const sortBy of contract.sortBy) {
      for (const sortOrder of contract.sortOrder) {
        await getProducts({ sortBy: sortBy as never, sortOrder: sortOrder as never });
      }
    }
    expect(urls).toHaveLength(contract.sortBy.length * contract.sortOrder.length);
    for (const u of urls) {
      const q = new URL(u, "http://x").searchParams;
      expect([...q.keys()].sort()).toEqual(["sortBy", "sortOrder"]);
      expect(contract.sortBy).toContain(q.get("sortBy"));
      expect(contract.sortOrder).toContain(q.get("sortOrder"));
    }
  });

  it("K-04 values outside the contract are refused before any request is made", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const bad of ["password", "PRICE", "", "price;x"]) {
      await expect(getProducts({ sortBy: bad as never })).rejects.toBeInstanceOf(ApiError);
    }
    await expect(getProducts({ sortBy: "price", sortOrder: "up" as never })).rejects.toBeInstanceOf(ApiError);
    await expect(getProducts({ sortOrder: "asc" })).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("K-05 the contract artifact matches its manifest, and the Backend's copy matches this one (strict: no Backend checkout is a FAILURE)", () => {
    // An explicit RIVE_BACKEND_DIR is the ONLY source: a wrong path must fail, not quietly fall back to another checkout next door.
    const candidates = process.env.RIVE_BACKEND_DIR
      ? [process.env.RIVE_BACKEND_DIR]
      : [
          resolve(root, ".backend"),
          resolve(root, "../rem-backend"),
          resolve(root, "../backend"),
          resolve(root, "../rive-api"),
          resolve(root, "../rive-backend"),
        ];
    const backend = candidates.find((d) => existsSync(resolve(d, "contracts/MANIFEST.json"))) ?? null;
    const result = checkContractPair(root, backend, process.env);
    expect(result.problems, result.problems.join("; ")).toEqual([]);
  });
});
