import { describe, expect, it, vi } from "vitest";
import { CATALOG_TAG, handleRevalidate } from "../revalidate-handler";

const SECRET = "a-long-enough-shared-secret";
const deps = () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() });
const post = (secret?: string, method = "POST") =>
  new Request("http://store/api/revalidate", { method, headers: secret ? { "x-revalidate-secret": secret } : {} });

describe("POST /api/revalidate", () => {
  it("with the right secret it refreshes the catalog tag and every page", async () => {
    const d = deps();
    const res = handleRevalidate(post(SECRET), d, SECRET);
    expect(res.status).toBe(200);
    expect(d.revalidateTag).toHaveBeenCalledWith(CATALOG_TAG, "max");
    expect(d.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it.each([
    ["no header", undefined],
    ["wrong secret", "nope-nope-nope-nope"],
    ["same length, wrong", "b-long-enough-shared-secret"],
    ["a prefix", SECRET.slice(0, 10)],
  ])("%s -> 401 and nothing is purged", (_n, given) => {
    const d = deps();
    expect(handleRevalidate(post(given as string | undefined), d, SECRET).status).toBe(401);
    expect(d.revalidateTag).not.toHaveBeenCalled();
    expect(d.revalidatePath).not.toHaveBeenCalled();
  });

  it("without a configured secret (or a short one) the route is closed (404)", () => {
    for (const secret of [undefined, "", "short"]) {
      const d = deps();
      expect(handleRevalidate(post("short"), d, secret).status).toBe(404);
      expect(d.revalidateTag).not.toHaveBeenCalled();
    }
  });

  it("other methods are refused", () => {
    expect(handleRevalidate(post(SECRET, "PUT"), deps(), SECRET).status).toBe(405);
  });
});

describe("the browser bundle must not pull in node:crypto", () => {
  it("lib/api.ts (bundled for the browser) imports the tag from a file with no imports of its own", async () => {
    const { readFileSync } = await import("node:fs");
    const api = readFileSync(new URL("../api.ts", import.meta.url), "utf8");
    const tagFile = readFileSync(new URL("../catalog-tag.ts", import.meta.url), "utf8");
    expect(api).toContain('from "./catalog-tag"');
    expect(api).not.toContain("revalidate-handler");
    expect(tagFile).not.toMatch(/^\s*import\s/m);
  });
});
