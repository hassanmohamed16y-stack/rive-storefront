/**
 * Content-Security-Policy of the storefront (STORE-SEC-01).
 *
 * Why 'unsafe-inline' is still in script-src: Next puts inline bootstrap scripts into every page, and the Meta Pixel snippet is inline.
 * Removing it needs a per-request nonce, which makes every page render dynamically: measured on the product page, 1,070 req/s cached
 * versus 127-158 req/s rendered per request. The policy below therefore closes everything that does NOT need a nonce, at no cost:
 * no script from any origin except this site and Meta's pixel loader, no plugins, no <base> or form hijack, no framing, no data sent to
 * hosts other than this site, the API and Meta. An attacker who injects markup can still run an inline script, but can no longer load
 * a script from their own server, post a form to it, or send stolen data to it with fetch/XHR/WebSocket.
 */
const META_SCRIPT = "https://connect.facebook.net";
const META_BEACON = "https://www.facebook.com";
const CLOUDINARY = "https://res.cloudinary.com";

/** The origin of the API address, or null when it is a path / missing / not http(s). */
export function apiOriginOf(apiUrl: string | undefined): string | null {
  const value = (apiUrl ?? "").trim();
  if (!value || value.startsWith("/")) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

export function buildCsp(opts: { apiUrl?: string; https: boolean; strictScripts?: boolean }): string {
  const api = apiOriginOf(opts.apiUrl);
  const directives: Array<[string, string[]]> = [
    ["default-src", ["'self'"]],
    // strictScripts (RIV-REV-014) drops 'unsafe-inline' from script-src. It is only ever sent as REPORT-ONLY (see strictCspReportOnlyHeader).
    ["script-src", opts.strictScripts ? ["'self'", META_SCRIPT] : ["'self'", "'unsafe-inline'", META_SCRIPT]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:", CLOUDINARY, META_BEACON]],
    ["font-src", ["'self'", "data:"]],
    ["connect-src", ["'self'", ...(api ? [api] : []), META_BEACON, META_SCRIPT]],
    ["media-src", ["'self'", "blob:", CLOUDINARY]],
    ["frame-src", ["'none'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'self'"]],
    ["manifest-src", ["'self'"]],
    ["worker-src", ["'self'", "blob:"]],
  ];
  const parts = directives.map(([name, values]) => `${name} ${values.join(" ")}`);
  if (opts.https) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

/** CSP_REPORT_ONLY=true at BUILD time sends the same policy as Content-Security-Policy-Report-Only (watch the browser console first, then enforce). Next bakes headers into the build, so changing it needs a rebuild. */
export function cspHeader(env: Record<string, string | undefined> = process.env) {
  const site = env.NEXT_PUBLIC_SITE_URL ?? "";
  return {
    key: env.CSP_REPORT_ONLY === "true" ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy",
    value: buildCsp({
      apiUrl: env.NEXT_PUBLIC_API_URL,
      https: site.startsWith("https://"),
    }),
  };
}

/**
 * RIV-REV-014: an OPT-IN second policy, sent as Content-Security-Policy-Report-Only, that is the enforced policy minus
 * 'unsafe-inline' in script-src. It blocks nothing; the browser console / report endpoint lists exactly which inline
 * scripts a nonce migration would have to cover. Enforcing it needs per-request nonces (dynamic rendering; measured at
 * ~1,070 -> ~127-158 req/s on the product page), which is a capacity decision for the owner, so it is not switched on
 * here. Enable with CSP_STRICT_REPORT=true at build time.
 */
export function strictCspReportOnlyHeader(env: Record<string, string | undefined> = process.env) {
  if (env.CSP_STRICT_REPORT !== "true") return null;
  const site = env.NEXT_PUBLIC_SITE_URL ?? "";
  return {
    key: "Content-Security-Policy-Report-Only",
    value: buildCsp({
      apiUrl: env.NEXT_PUBLIC_API_URL,
      https: site.startsWith("https://"),
      strictScripts: true,
    }),
  };
}
