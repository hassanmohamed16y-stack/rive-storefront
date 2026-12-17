import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  buildQueryString,
  getBanners,
  getCategories,
  getCollection,
  getCollections,
  getProduct,
  getProducts,
  getPublicSiteSettings,
  getShippingZones,
  getSiteSettings,
  getStaticPage,
} from "../api";

const API_URL = "https://api.example.com";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", API_URL);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("buildQueryString", () => {
  it("builds a query string from params", () => {
    expect(buildQueryString({ page: 2, limit: 10 })).toBe("?page=2&limit=10");
  });

  it("skips undefined, null, and empty values", () => {
    expect(buildQueryString({ page: 1, category: "", search: undefined, x: null })).toBe("?page=1");
  });

  it("returns an empty string when there are no params", () => {
    expect(buildQueryString({})).toBe("");
  });

  it("encodes boolean values", () => {
    expect(buildQueryString({ hasDiscount: true, isFeatured: false })).toBe("?hasDiscount=true&isFeatured=false");
  });
});

describe("getProducts", () => {
  it("requests /api/v1/products with the given params", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } }));
    await getProducts({ page: 1, limit: 20, category: "dresses", search: "فستان" });
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toBe(
      `${API_URL}/api/v1/products?page=1&limit=20&category=dresses&search=%D9%81%D8%B3%D8%AA%D8%A7%D9%86`,
    );
  });

  it("omits empty params from the query string", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [], meta: {} }));
    await getProducts({ page: 1, search: "", minPrice: undefined });
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toBe(`${API_URL}/api/v1/products?page=1`);
  });

  it("RIV-REV-037: sends hasDiscount and inStockOnly to the backend (filters run before pagination), and omits them when off", async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ data: [], meta: {} }));
    await getProducts({ page: 3, hasDiscount: true, inStockOnly: true });
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/api/v1/products?page=3&hasDiscount=true&inStockOnly=true`);
    fetchMock.mockClear();
    await getProducts({ page: 1, hasDiscount: false, inStockOnly: false });
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/api/v1/products?page=1`);
  });

  it("uses revalidate of 60 seconds by default", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [], meta: {} }));
    await getProducts();
    const init = fetchMock.mock.calls[0][1] as { next: { revalidate: number } };
    expect(init.next.revalidate).toBe(60);
  });

  it("accepts a custom revalidate value", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [], meta: {} }));
    await getProducts({}, 300);
    const init = fetchMock.mock.calls[0][1] as { next: { revalidate: number } };
    expect(init.next.revalidate).toBe(300);
  });

  it("rejects limit > 100 without calling fetch", async () => {
    await expect(getProducts({ limit: 101 })).rejects.toThrow(ApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects limit < 1 without calling fetch", async () => {
    await expect(getProducts({ limit: 0 })).rejects.toThrow(ApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts limit = 100", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [], meta: {} }));
    await expect(getProducts({ limit: 100 })).resolves.toBeDefined();
  });
});

describe("endpoint URLs", () => {
  it.each([
    ["getProduct", () => getProduct("summer-dress"), "/api/v1/products/summer-dress"],
    ["getCategories", () => getCategories(), "/api/v1/categories"],
    ["getCollections", () => getCollections(), "/api/v1/collections"],
    ["getCollection", () => getCollection("summer-vibe"), "/api/v1/collections/summer-vibe"],
    ["getBanners", () => getBanners(), "/api/v1/banners"],
    ["getSiteSettings", () => getSiteSettings(), "/api/v1/settings/site/public"],
    ["getPublicSiteSettings", () => getPublicSiteSettings(), "/api/v1/settings/site/public"],
    ["getShippingZones", () => getShippingZones(), "/api/v1/shipping-zones"],
  ])("%s calls the expected endpoint", async (_name, call, path) => {
    fetchMock.mockResolvedValue(jsonResponse([]));
    await call();
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}${path}`);
  });

  it("URL-encodes the product slug", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    await getProduct("فستان صيفي");
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toBe(`${API_URL}/api/v1/products/${encodeURIComponent("فستان صيفي")}`);
  });

  it("URL-encodes the collection slug", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    await getCollection("تشكيلة الصيف");
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toBe(`${API_URL}/api/v1/collections/${encodeURIComponent("تشكيلة الصيف")}`);
  });

  it("strips a trailing slash from NEXT_PUBLIC_API_URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", `${API_URL}/`);
    fetchMock.mockResolvedValue(jsonResponse([]));
    await getCategories();
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/api/v1/categories`);
  });

  it("renders pages through the internal backend address when API_INTERNAL_URL is set", async () => {
    vi.stubEnv("API_INTERNAL_URL", "http://backend:3000");
    fetchMock.mockResolvedValue(jsonResponse([]));
    await getCategories();
    expect(fetchMock.mock.calls[0][0]).toBe("http://backend:3000/api/v1/categories");
  });

  it("ignores API_INTERNAL_URL in the browser", async () => {
    vi.stubEnv("API_INTERNAL_URL", "http://backend:3000");
    vi.stubGlobal("window", {});
    fetchMock.mockResolvedValue(jsonResponse([]));
    await getCategories();
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/api/v1/categories`);
  });
});

describe("list response normalization", () => {
  const dummyItem = { id: "1", name: "Test" };

  it.each([
    ["getCategories", getCategories],
    ["getCollections", getCollections],
    ["getBanners", getBanners],
    ["getShippingZones", getShippingZones],
  ])("%s returns array directly if body is an array", async (_name, fn) => {
    fetchMock.mockResolvedValue(jsonResponse([dummyItem]));
    const result = await fn();
    expect(result).toEqual([dummyItem]);
  });

  it.each([
    ["getCategories", getCategories],
    ["getCollections", getCollections],
    ["getBanners", getBanners],
    ["getShippingZones", getShippingZones],
  ])("%s extracts data array if body is envelope object", async (_name, fn) => {
    fetchMock.mockResolvedValue(
      jsonResponse({ data: [dummyItem], meta: { page: 1, limit: 10, total: 1, totalPages: 1 } }),
    );
    const result = await fn();
    expect(result).toEqual([dummyItem]);
  });

  it.each([
    ["getCategories", getCategories, "/categories"],
    ["getCollections", getCollections, "/collections"],
    ["getBanners", getBanners, "/banners"],
    ["getShippingZones", getShippingZones, "/shipping-zones"],
  ])("%s throws ApiError(502) if response shape is invalid", async (_name, fn, path) => {
    fetchMock.mockResolvedValue(jsonResponse({ unexpected: true }));
    const promise = fn();
    await expect(promise).rejects.toThrow(ApiError);
    await expect(promise).rejects.toMatchObject({
      status: 502,
      message: `Unexpected response shape from ${path}`,
    });
  });
});

describe("errors", () => {
  it("throws when NEXT_PUBLIC_API_URL is missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "");
    await expect(getCategories()).rejects.toThrow("NEXT_PUBLIC_API_URL");
  });

  it("throws ApiError with status and backend message", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: "المنتج غير موجود" }, 404));
    const error = await getProduct("missing").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(404);
    expect((error as ApiError).message).toBe("المنتج غير موجود");
  });

  it("throws ApiError with a default message when the body is not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("oops", { status: 500 }));
    const error = await getCategories().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(500);
    expect((error as ApiError).message).toContain("500");
  });

  it("does not fall back to fake data on failure", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, 503));
    await expect(getBanners()).rejects.toThrow(ApiError);
  });

  it("times out after 10 seconds with an ApiError", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    const promise = getCategories();
    const assertion = expect(promise).rejects.toMatchObject({
      name: "ApiError",
      status: 408,
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
  });
});

describe("getStaticPage", () => {
  it("fetches /static-pages/:slug", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ id: "1", slug: "faq", titleAr: "الأسئلة", contentAr: "x", isPublished: true }),
    );
    const page = await getStaticPage("faq");
    expect(page.titleAr).toBe("الأسئلة");
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/api/v1/static-pages/faq`);
  });

  it("throws ApiError(404) for a missing page", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: "Not found" }, 404));
    await expect(getStaticPage("nope")).rejects.toMatchObject({ status: 404 });
  });
});

describe("links that come from the API are filtered before they reach an <a href>", () => {
  it("getSiteSettings / getPublicSiteSettings null out non-http(s) social links and keep good ones", async () => {
    for (const fn of [getSiteSettings, getPublicSiteSettings]) {
      fetchMock.mockResolvedValue(
        jsonResponse({
          instagramUrl: "javascript:alert(1)",
          facebookUrl: "https://facebook.com/rive",
          tiktokUrl: "data:text/html,x",
          email: "a@b.c",
        }),
      );
      const s = (await fn()) as unknown as Record<string, unknown>;
      expect(s.instagramUrl).toBeNull();
      expect(s.facebookUrl).toBe("https://facebook.com/rive");
      expect(s.tiktokUrl).toBeNull();
      expect(s.email).toBe("a@b.c");
    }
  });

  it("getBanners keeps store paths and https links, drops javascript: and //host", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        { id: "1", linkUrl: "/shop" },
        { id: "2", linkUrl: "https://riveeg.com/offers" },
        { id: "3", linkUrl: "javascript:alert(1)" },
        { id: "4", linkUrl: "//evil.example" },
      ]),
    );
    const banners = await getBanners();
    expect(banners.map((b) => b.linkUrl)).toEqual(["/shop", "https://riveeg.com/offers", null, null]);
  });
});
