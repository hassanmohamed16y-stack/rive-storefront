import { describe, expect, it } from "vitest";
import { safeHttpUrl } from "@/lib/safe-url";

describe("safeHttpUrl", () => {
  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "data:text/html,<b>x</b>",
    "vbscript:x",
    "//evil.example",
    "/relative",
    "",
    "   ",
    null,
    undefined,
  ])("drops %s", (value) => expect(safeHttpUrl(value as string | null | undefined)).toBeNull());
  it("keeps http and https links", () => {
    expect(safeHttpUrl("https://bosta.co/track/999")).toBe("https://bosta.co/track/999");
    expect(safeHttpUrl(" http://t.example.com/a?b=1 ")).toBe("http://t.example.com/a?b=1");
  });
});

import { safeLinkTarget } from "@/lib/safe-url";

describe("safeLinkTarget", () => {
  it("keeps store paths and http(s) addresses", () => {
    expect(safeLinkTarget("/shop")).toBe("/shop");
    expect(safeLinkTarget(" /categories/x?y=1 ")).toBe("/categories/x?y=1");
    expect(safeLinkTarget("https://riveeg.com/offers")).toBe("https://riveeg.com/offers");
  });
  it.each(["//evil.example", "/\\evil.example", "javascript:alert(1)", "data:x", "relative/path", "", null, undefined])(
    "drops %s",
    (v) => expect(safeLinkTarget(v as string | null | undefined)).toBeNull(),
  );
});
