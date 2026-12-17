/**
 * Returns the URL only when it is an absolute http(s) address, otherwise null.
 * Links that come from the API (carrier tracking pages) are rendered as <a href>, so a stored
 * `javascript:` / `data:` value must never reach the DOM, whatever the backend let through.
 */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** A link target for a button: an http(s) address or a path on this store ("/shop"); never "//host", javascript: or data:. */
export function safeLinkTarget(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) return trimmed;
  return safeHttpUrl(trimmed);
}
