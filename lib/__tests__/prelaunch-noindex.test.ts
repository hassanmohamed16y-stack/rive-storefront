import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import { SEARCH_INDEXING_ENABLED } from "@/lib/seo";

describe("pre-launch search lock", () => {
  it("keeps search indexing off until launch", () => {
    expect(SEARCH_INDEXING_ENABLED).toBe(false);
  });

  it("robots.txt disallows the store for everyone except Meta crawlers while locked", () => {
    expect(robots()).toEqual({
      rules: [
        { userAgent: ["facebookexternalhit", "meta-externalagent", "Facebot"], allow: "/" },
        { userAgent: "*", disallow: "/" },
      ],
    });
  });
});
