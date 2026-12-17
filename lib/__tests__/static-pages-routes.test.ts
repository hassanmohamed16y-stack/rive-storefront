import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

const { getStaticPage, ApiError } = vi.hoisted(() => ({
  getStaticPage: vi.fn(),
  // One class shared by the test and the mocked module (the factory may run once per importer).
  ApiError: class ApiError extends Error {
    constructor(
      readonly status: number,
      message: string,
    ) {
      super(message);
    }
  },
}));
vi.mock("@/lib/api", () => ({ getStaticPage, ApiError }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import StaticPageRoute, { ALLOWED_PAGE_SLUGS } from "@/app/pages/[slug]/page";

beforeEach(() => {
  getStaticPage.mockReset();
});

describe("P3-7-S4-3: /pages/privacy", () => {
  it("is an allowed slug", () => {
    expect(ALLOWED_PAGE_SLUGS).toContain("privacy");
  });

  it("renders the owner's published policy", async () => {
    getStaticPage.mockResolvedValue({
      slug: "privacy",
      titleAr: "سياسة الخصوصية",
      contentAr: "<p>نص المالك</p>",
      isPublished: true,
    });
    const tree = await StaticPageRoute({ params: Promise.resolve({ slug: "privacy" }) });
    expect(renderToStaticMarkup(tree)).toContain("نص المالك");
  });

  it("does not 404 when the policy has not been written yet, and invents no policy text", async () => {
    getStaticPage.mockRejectedValue(new ApiError(404, "not found"));
    const tree = renderToStaticMarkup(await StaticPageRoute({ params: Promise.resolve({ slug: "privacy" }) }));
    expect(tree).toContain("سياسة الخصوصية");
    expect(tree).toContain("قريبًا");
    expect(tree).not.toMatch(/نجمع|نشارك|بياناتك/);
  });

  it.each([
    ["faq", "الأسئلة الشائعة"],
    ["return-policy", "سياسة الاستبدال والاسترجاع"],
    ["size-guide", "دليل المقاسات"],
    ["discreet-packaging", "التغليف الخصوصي"],
  ])(
    "E3: /pages/%s on an empty install is a designed coming-soon page, not a 404, with no invented text",
    async (slug, title) => {
      getStaticPage.mockRejectedValue(new ApiError(404, "not found"));
      const tree = renderToStaticMarkup(await StaticPageRoute({ params: Promise.resolve({ slug }) }));
      expect(tree).toContain(title);
      expect(tree).toContain("قريبًا");
      expect(tree).toContain('data-testid="page-coming-soon"');
      expect(tree).not.toMatch(/خلال \d+|يوم|ضمان|نسترد/);
    },
  );

  it("an unpublished page also shows coming soon; a published one shows the owner's text", async () => {
    getStaticPage.mockResolvedValueOnce({ slug: "faq", titleAr: "x", contentAr: "<p>x</p>", isPublished: false });
    expect(renderToStaticMarkup(await StaticPageRoute({ params: Promise.resolve({ slug: "faq" }) }))).toContain(
      "قريبًا",
    );
    getStaticPage.mockResolvedValueOnce({
      slug: "faq",
      titleAr: "أسئلتنا",
      contentAr: "<p>نص المالكة</p>",
      isPublished: true,
    });
    const tree = renderToStaticMarkup(await StaticPageRoute({ params: Promise.resolve({ slug: "faq" }) }));
    expect(tree).toContain("نص المالكة");
    expect(tree).not.toContain("page-coming-soon");
  });

  it("other missing pages (terms, about-us) still 404", async () => {
    getStaticPage.mockRejectedValue(new ApiError(404, "not found"));
    await expect(StaticPageRoute({ params: Promise.resolve({ slug: "terms" }) })).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("P3-7-S4-3: every internal page link in footer/consent resolves", () => {
  it("each /pages/<slug> href is an allowed slug", () => {
    const files = ["components/footer.tsx", "components/consent-banner.tsx"];
    for (const f of files) {
      expect(existsSync(f)).toBe(true);
      for (const m of readFileSync(f, "utf8").matchAll(/href="\/pages\/([a-z-]+)"/g)) {
        expect(ALLOWED_PAGE_SLUGS, `${f} links /pages/${m[1]}`).toContain(m[1]);
      }
    }
  });
});
