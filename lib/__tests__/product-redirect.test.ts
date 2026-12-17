// A6: a renamed product's old link answers a permanent redirect to the current slug (no network: fetch is faked).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getProductRedirect } from "../api";

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.com");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("getProductRedirect", () => {
  it("PR-1 returns the current slug and asks the redirect route with the old slug encoded", async () => {
    fetchMock.mockResolvedValueOnce(json({ slug: "new-dress" }));
    await expect(getProductRedirect("فستان قديم")).resolves.toBe("new-dress");
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `https://api.example.com/api/v1/products/redirect/${encodeURIComponent("فستان قديم")}`,
    );
  });

  it("PR-2 an unknown slug (404) is null, never an error", async () => {
    fetchMock.mockResolvedValueOnce(json({ message: "nope" }, 404));
    await expect(getProductRedirect("nothing")).resolves.toBeNull();
  });

  it("PR-3 a malformed answer or a redirect to itself is null (no redirect loop)", async () => {
    fetchMock.mockResolvedValueOnce(json({ slug: 5 }));
    await expect(getProductRedirect("a")).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(json({ slug: "a" }));
    await expect(getProductRedirect("a")).resolves.toBeNull();
  });

  it("PR-4 a server error is not hidden as a 404", async () => {
    fetchMock.mockResolvedValueOnce(json({ message: "boom" }, 500));
    await expect(getProductRedirect("a")).rejects.toMatchObject({ status: 500 });
  });

  it("PR-5 the product page redirects permanently only on a 404 that has a current slug, else notFound()", () => {
    const src = readFileSync(join(__dirname, "../../app/product/[slug]/page.tsx"), "utf8");
    expect(src).toContain("permanentRedirect(`/product/${encodeURIComponent(current)}`)");
    expect(src.indexOf("getProductRedirect(slug)")).toBeLessThan(src.indexOf("notFound();\n    }\n    throw error;"));
  });
});
