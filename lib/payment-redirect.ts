/**
 * Where the browser may be sent to pay. The backend builds the hosted checkout address itself
 * (rive-backend src/payment/paymob.service.ts: `https://accept.paymob.com/unifiedcheckout/?publicKey=...`),
 * so that is the only destination trusted by default: HTTPS, that exact host, that path, no user info,
 * no port. Another host can be added only through NEXT_PUBLIC_PAYMENT_REDIRECT_HOSTS (comma separated
 * exact host names), for example if the provider moves its checkout. Anything else is refused: a
 * malformed address, http, a look-alike host, user info, a protocol-relative "//host" or a "javascript:" URL.
 */
export const DEFAULT_PAYMENT_REDIRECT_HOSTS = ["accept.paymob.com"] as const;
export const PAYMENT_REDIRECT_PATH_PREFIX = "/unifiedcheckout/";

function configuredHosts(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter((h) => /^[a-z0-9.-]+$/.test(h) && h.includes("."));
}

export function trustedPaymentHosts(
  extra: string | undefined = process.env.NEXT_PUBLIC_PAYMENT_REDIRECT_HOSTS,
): string[] {
  return [...new Set([...DEFAULT_PAYMENT_REDIRECT_HOSTS, ...configuredHosts(extra)])];
}

/** The URL when it is a trusted hosted-checkout address, otherwise null. */
export function trustedPaymentRedirect(value: unknown, hosts: string[] = trustedPaymentHosts()): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  // Must be an absolute https URL as written: "//host", "/path" and "javascript:" are never accepted.
  if (!/^https:\/\/[^/\s\\]/i.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!hosts.includes(url.hostname.toLowerCase())) return null;
  if (!url.pathname.toLowerCase().startsWith(PAYMENT_REDIRECT_PATH_PREFIX)) return null;
  return url.toString();
}
