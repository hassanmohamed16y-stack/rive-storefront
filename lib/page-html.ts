import sanitizeHtml from "sanitize-html";

/**
 * P3-7 / S4-2: the dashboard's page editor writes HTML (bold, headings, lists) and previews it sanitized.
 * The store renders the same content, sanitized on the server with an allow-list (never raw API text).
 * Content with no tags at all keeps the previous behaviour: blank-line separated paragraphs of plain text.
 */
const ALLOWED_TAGS = ["p", "br", "b", "strong", "i", "em", "u", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "a"];

function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const LOOKS_LIKE_HTML = /<\/?[a-z][a-z0-9]*(\s[^>]*)?>/i;

export function renderPageHtml(content: string): string {
  const source = content ?? "";
  if (!LOOKS_LIKE_HTML.test(source)) {
    return source
      .split(/\r?\n\s*\r?\n/)
      .map((block) => block.trim())
      .filter(Boolean)
      .map((block) => `<p>${escapeText(block).replace(/\r?\n/g, "<br />")}</p>`)
      .join("");
  }
  return sanitizeHtml(source, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: { a: ["href", "rel"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowProtocolRelative: false,
    // h1 in content would compete with the page title: demote it.
    transformTags: {
      h1: "h2",
      a: (tagName, attribs) => ({
        tagName,
        attribs: { ...attribs, rel: "noopener noreferrer nofollow" },
      }),
    },
    disallowedTagsMode: "discard",
  });
}
