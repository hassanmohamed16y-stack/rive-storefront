import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    status = 404;
  }
  return {
    ApiError,
    getStaticPage: vi.fn(async (slug: string) => {
      if (slug === "missing") throw new ApiError("nf");
      if (slug === "broken") throw new TypeError("network");
      if (slug === "draft") return { slug, contentAr: "x", isPublished: false };
      return { slug, contentAr: "<p>سطر أول</p><p>سطر ثان</p>", isPublished: true };
    }),
  };
});

import { firstPlainLine, loadOptionalPage } from "@/lib/page-lines";

describe("firstPlainLine", () => {
  it("PL-1 takes the first non-empty plain line, without tags", () => {
    expect(firstPlainLine("<p>سطر أول</p><p>سطر ثان</p>")).toBe("سطر أول");
    expect(firstPlainLine("\n\n  hello   world \nsecond")).toBe("hello world");
    expect(firstPlainLine("<script>alert(1)</script>ok")).toBe("alert(1) ok");
  });
  it("PL-2 empty, tag-only or missing content gives null", () => {
    for (const v of [undefined, null, "", "   ", "<p></p>", "<br/><br/>"]) expect(firstPlainLine(v)).toBeNull();
  });
  it("PL-3 is cut at the limit by characters", () => {
    expect(Array.from(firstPlainLine("😀".repeat(300), 20)!)).toHaveLength(20);
  });
});

describe("loadOptionalPage", () => {
  it("PL-4 a published page is returned; missing, unpublished or failing pages are null and never throw", async () => {
    expect((await loadOptionalPage("size-guide"))?.slug).toBe("size-guide");
    expect(await loadOptionalPage("missing")).toBeNull();
    expect(await loadOptionalPage("draft")).toBeNull();
    expect(await loadOptionalPage("broken")).toBeNull();
  });
});
