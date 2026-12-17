/**
 * Pre-launch lock: while this is false the whole store asks search engines not to
 * index or follow it (meta robots tag + robots.txt). Flip to true on launch day.
 */
export const SEARCH_INDEXING_ENABLED = false;

/** Public address of the store, used for absolute links in share cards and the sitemap. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://riveeg.com").replace(/\/+$/, "");

export const SITE_NAME = "RIVÉ";
export const SITE_DESCRIPTION = "علامة أزياء مصرية راقية متخصصة في ملابس البيت واللانجري الفاخر.";
