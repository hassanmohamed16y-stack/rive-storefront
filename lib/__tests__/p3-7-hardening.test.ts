import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { getProducts } from "../api";

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

describe("P3-7-S4-15: error boundaries never print error.message", () => {
  it("no error.tsx renders error.message", () => {
    const files = walk("app").filter((f) => f.endsWith("/error.tsx"));
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/error\.message/);
  });
});

describe("P3-7-S4-10: searches are not stored in the server data cache", () => {
  afterEach(() => vi.unstubAllGlobals());

  async function fetchOptionsFor(params: Parameters<typeof getProducts>[0]) {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.com");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: [], meta: {} }), { headers: { "Content-Type": "application/json" } }),
      );
    vi.stubGlobal("fetch", fetchMock);
    await getProducts(params);
    return fetchMock.mock.calls[0][1] as { cache?: string; next?: unknown };
  }

  it("a search request uses no-store", async () => {
    expect((await fetchOptionsFor({ page: 1, search: "abc" })).cache).toBe("no-store");
  });

  it("a plain listing keeps the cache", async () => {
    const o = await fetchOptionsFor({ page: 1 });
    expect(o.cache).toBeUndefined();
    expect(o.next).toBeDefined();
  });

  it("the shop page caps the search length", () => {
    const src = readFileSync("app/shop/page.tsx", "utf8");
    expect(src).toMatch(/MAX_SEARCH_LENGTH/);
  });
});

describe("P3-7-S3-003: database dumps cannot be committed by accident", () => {
  it(".gitignore covers dump and backup files", () => {
    const g = readFileSync(".gitignore", "utf8");
    for (const p of ["*.sql", "*.sql.gz", "*.dump", "backups/"]) expect(g).toContain(p);
  });
});
