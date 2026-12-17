// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Footer } from "@/components/footer";
import type { SiteSettings } from "@/lib/types";

afterEach(cleanup);

describe("Footer headings", () => {
  it("are all h2: the footer sits after pages whose only heading above it may be the h1, so h3/h4 would skip levels (axe heading-order)", () => {
    render(
      <>
        <h1>Page</h1>
        <Footer settings={{ instagramUrl: "https://instagram.com/rive" } as unknown as SiteSettings} categories={[]} />
      </>,
    );
    const levels = screen.getAllByRole("heading").map((h) => h.tagName);
    expect(levels.slice(1).length).toBeGreaterThan(0);
    expect(levels.slice(1).every((tag) => tag === "H2")).toBe(true);
  });
});
