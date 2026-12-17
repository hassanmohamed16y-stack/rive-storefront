// Reads and validates the environment of the E2E suites. Every suite, read-only or not, only runs
// against a target declared as non-production (E2E_TARGET_ENV) whose hosts do not look like production. Plain ESM (no TypeScript) so that the
// preflight script (node), the Playwright config and the unit tests all use the same rules.
// Values are never printed: errors name variables, never their contents.

/** Hosts under these domains are production. Only a first label that clearly says "not production" is allowed. */
const PRODUCTION_DOMAINS = ["riveeg.com"];
/** A first label such as "staging", "api-staging" or "e2e-api" marks a non-production host. */
const NON_PRODUCTION_LABEL = /(^|-)(staging|stg|stage|test|qa|e2e|dev)(-|$)/i;

const TARGET_ENVS = ["staging", "local"];

/** @param {unknown} value */
const text = (value) => (typeof value === "string" ? value.trim() : "");

/**
 * @param {string} name
 * @param {string} raw
 * @returns {{ ok: true, url: URL } | { ok: false, problem: string }}
 */
function parseOrigin(name, raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, problem: `${name} is not a valid absolute URL` };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, problem: `${name} must start with http:// or https://` };
  }
  return { ok: true, url };
}

/** Lower-cased, without the trailing dot of a fully qualified name ("riveeg.com." is still riveeg.com). */
export function normalizeHost(hostname) {
  return hostname.toLowerCase().replace(/\.+$/, "");
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** @param {string} hostname @param {string[]} extraProductionHosts */
export function isProductionHost(hostname, extraProductionHosts = []) {
  const host = normalizeHost(hostname);
  if (extraProductionHosts.map(normalizeHost).includes(host)) return true;
  for (const domain of PRODUCTION_DOMAINS) {
    if (host === domain) return true;
    if (host.endsWith(`.${domain}`)) {
      const firstLabel = host.slice(0, host.length - domain.length - 1).split(".")[0];
      // "staging.riveeg.com" and "api-staging.riveeg.com" are fine, "www." / "api." / "admin." are not.
      if (!NON_PRODUCTION_LABEL.test(firstLabel)) return true;
    }
  }
  return false;
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {{ requireAdmin?: boolean }} [options]
 *   requireAdmin: the admin credentials must be present (the dedicated order-suite CI).
 * @returns {{ ok: boolean, errors: string[], config: {
 *   storeUrl: string, apiUrl: string, adminUrl: string, targetEnv: string,
 *   hasAdminLogin: boolean, hosts: string[], productionHosts: string[] } }}
 */
export function resolveE2eEnv(env, options = {}) {
  const errors = [];
  const extraProduction = text(env.E2E_PRODUCTION_HOSTS)
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);

  const storeRaw = text(env.STORE_URL);
  const apiRaw = text(env.API_URL);
  const adminRaw = text(env.ADMIN_URL);
  const email = text(env.E2E_ADMIN_EMAIL);
  const password = typeof env.E2E_ADMIN_PASSWORD === "string" ? env.E2E_ADMIN_PASSWORD : "";
  const targetEnv = text(env.E2E_TARGET_ENV).toLowerCase();

  /** @type {Record<string, URL>} */
  const parsed = {};
  for (const [name, raw, required] of /** @type {const} */ ([
    ["STORE_URL", storeRaw, true],
    ["API_URL", apiRaw, true],
    ["ADMIN_URL", adminRaw, Boolean(options.requireAdmin)],
  ])) {
    if (!raw) {
      if (required) errors.push(`${name} is required but empty or not set`);
      continue;
    }
    const result = parseOrigin(name, raw);
    if (!result.ok) {
      errors.push(result.problem);
    } else if (result.url.username || result.url.password) {
      // "https://staging.riveeg.com@riveeg.com" style tricks, and credentials in a URL.
      errors.push(`${name} must not contain a user name or password`);
    } else {
      parsed[name] = result.url;
    }
  }

  if (options.requireAdmin) {
    if (!email) errors.push("E2E_ADMIN_EMAIL is required but empty or not set");
    if (!password) errors.push("E2E_ADMIN_PASSWORD is required but empty or not set");
  }

  // Declared, never assumed: an unset or unknown target is refused (an E2E run is never "just try it").
  if (!targetEnv) {
    errors.push("E2E_TARGET_ENV is required (staging, or local for loopback addresses only)");
  } else if (!TARGET_ENVS.includes(targetEnv)) {
    errors.push(`E2E_TARGET_ENV must be one of: ${TARGET_ENVS.join(", ")}`);
  }

  const hosts = Object.values(parsed).map((url) => normalizeHost(url.hostname));
  for (const [name, url] of Object.entries(parsed)) {
    const host = normalizeHost(url.hostname);
    if (isProductionHost(host, extraProduction)) {
      errors.push(`${name} points at a production host: E2E never runs against production`);
    } else if (targetEnv === "local" && !LOOPBACK.has(host)) {
      errors.push(`${name} is not a loopback address: E2E_TARGET_ENV=local is for this machine only`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    config: {
      storeUrl: parsed.STORE_URL ? parsed.STORE_URL.origin : "",
      apiUrl: parsed.API_URL ? parsed.API_URL.origin : "",
      adminUrl: parsed.ADMIN_URL ? parsed.ADMIN_URL.href.replace(/\/+$/, "") : "",
      targetEnv,
      hasAdminLogin: Boolean(parsed.ADMIN_URL && email && password),
      hosts: [...new Set(hosts)],
      productionHosts: extraProduction.map(normalizeHost),
    },
  };
}
