import { describe, it, expect } from "vitest";
import { renderPageHtml } from "@/lib/page-html";

describe("P3-7-S4-2: static page HTML is rendered, sanitized", () => {
  it("keeps the formatting the dashboard toolbar produces", () => {
    const html = renderPageHtml("<h2>سياسة الاسترجاع</h2><p>نص <b>مهم</b> و<i>مائل</i></p><ul><li>أ</li></ul>");
    expect(html).toContain("<h2>سياسة الاسترجاع</h2>");
    expect(html).toContain("<b>مهم</b>");
    expect(html).toContain("<ul><li>أ</li></ul>");
  });

  it("strips scripts, event handlers, iframes and javascript: links", () => {
    const html = renderPageHtml(
      '<p onclick="x()">a</p><script>alert(1)</script><iframe src="https://e.x"></iframe><img src=x onerror=y()><a href="javascript:alert(1)">l</a>',
    );
    expect(html).not.toMatch(/script|onclick|onerror|iframe|<img|javascript:/i);
    expect(html).toContain("<p>a</p>");
  });

  it("only allows http(s) and mailto/tel links, and forces rel on external ones", () => {
    const html = renderPageHtml('<a href="https://example.com">x</a><a href="data:text/html,hi">y</a>');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('rel="noopener noreferrer nofollow"');
    expect(html).not.toContain("data:");
  });

  it("plain text (no tags) keeps its paragraphs, as before", () => {
    const html = renderPageHtml("الفقرة الأولى\n\nالفقرة الثانية");
    expect(html).toBe("<p>الفقرة الأولى</p><p>الفقرة الثانية</p>");
  });

  it("plain text with < is escaped, not interpreted", () => {
    expect(renderPageHtml("a < b و c > d")).toBe("<p>a &lt; b و c &gt; d</p>");
  });
});

import { readFileSync } from "node:fs";

describe("P3-7-S4-2: the route uses the sanitizer", () => {
  it("only sanitized HTML reaches dangerouslySetInnerHTML on the static page route", () => {
    const src = readFileSync("app/pages/[slug]/page.tsx", "utf8");
    expect(src).toContain("renderPageHtml(page.contentAr)");
    expect(src).toContain("__html: html");
    expect(src.match(/dangerouslySetInnerHTML/g)).toHaveLength(1);
  });
});
