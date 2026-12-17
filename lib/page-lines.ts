import { ApiError, getStaticPage } from "@/lib/api";

/**
 * The first plain-text line of a page the owner wrote: tags removed, entities of the few common kinds decoded, whitespace collapsed,
 * cut at `maxLength`. React escapes it when shown, so nothing here can add markup. Empty -> null (the caller hides the line).
 */
export function firstPlainLine(content: string | null | undefined, maxLength = 140): string | null {
  if (typeof content !== "string") return null;
  const withBreaks = content.replace(/<\s*(br|\/p|\/div|\/li|\/h[1-6])\s*\/?>/gi, "\n");
  const text = withBreaks
    .replace(/<[^>]*>?/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
  for (const raw of text.split(/\n/)) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (line) return Array.from(line).slice(0, maxLength).join("");
  }
  return null;
}

/** A published page of the owner's, or null when it does not exist, is unpublished or cannot be loaded. Never throws. */
export async function loadOptionalPage(slug: string, revalidate = 300) {
  try {
    const page = await getStaticPage(slug, revalidate);
    return page.isPublished === false ? null : page;
  } catch (error) {
    if (error instanceof ApiError) return null;
    return null;
  }
}

/** Which of these page slugs the owner has published. Never throws: when the API is down the answer is "none" (links stay hidden). */
export async function loadPublishedSlugs(slugs: readonly string[], revalidate = 300): Promise<string[]> {
  const pages = await Promise.all(slugs.map((slug) => loadOptionalPage(slug, revalidate)));
  return slugs.filter((_, i) => pages[i] !== null);
}
