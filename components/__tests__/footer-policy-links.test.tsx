// @vitest-environment jsdom
import { render, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Footer } from "@/components/footer";

afterEach(cleanup);

const hrefs = (c: HTMLElement) => Array.from(c.querySelectorAll("a")).map((a) => a.getAttribute("href"));

describe("E3: footer policy links appear only for pages that exist", () => {
  it("empty install: no return-policy and no FAQ link", () => {
    const { container } = render(<Footer settings={null} categories={[]} />);
    expect(hrefs(container)).not.toContain("/pages/return-policy");
    expect(hrefs(container)).not.toContain("/pages/faq");
  });
  it("each link shows when its page exists", () => {
    const { container } = render(<Footer settings={null} categories={[]} pages={["faq"]} />);
    expect(hrefs(container)).toContain("/pages/faq");
    expect(hrefs(container)).not.toContain("/pages/return-policy");
    cleanup();
    const both = render(<Footer settings={null} categories={[]} pages={["faq", "return-policy"]} />);
    expect(hrefs(both.container)).toEqual(expect.arrayContaining(["/pages/faq", "/pages/return-policy"]));
  });
});
