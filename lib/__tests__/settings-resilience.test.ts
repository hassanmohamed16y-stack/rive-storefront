import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

const { getPublicSiteSettings } = vi.hoisted(() => ({ getPublicSiteSettings: vi.fn() }));
vi.mock("@/lib/api", () => ({ getPublicSiteSettings, getSiteSettings: getPublicSiteSettings }));

import { getSettingsOrNull } from "@/lib/settings-safe";

describe("P3-7-S4-7: a settings outage does not take the catalogue down", () => {
  it("getSettingsOrNull returns null instead of throwing", async () => {
    getPublicSiteSettings.mockRejectedValue(new Error("timeout"));
    await expect(getSettingsOrNull()).resolves.toBeNull();
    getPublicSiteSettings.mockResolvedValue({ storeName: "RIVÉ", isMaintenanceMode: false });
    await expect(getSettingsOrNull()).resolves.toMatchObject({ storeName: "RIVÉ" });
  });

  it("catalogue pages read settings through the tolerant helper (never an unguarded await)", () => {
    const pages = [
      "app/shop/page.tsx",
      "app/offers/page.tsx",
      "app/under-200/page.tsx",
      "app/categories/page.tsx",
      "app/collections/page.tsx",
      "app/collections/[slug]/page.tsx",
      "app/product/[slug]/page.tsx",
    ];
    for (const f of pages) {
      const src = readFileSync(f, "utf8");
      expect(src, f).toContain("getSettingsOrNull");
      expect(src, f).not.toMatch(/await (getSiteSettings|getPublicSiteSettings)\(/);
    }
  });
});
