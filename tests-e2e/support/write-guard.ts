import type { Page } from "@playwright/test";
import { normalizeHost } from "./env.mjs";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

type GuardMode =
  | { mode: "block-writes-to"; hosts: string[] } // read-only suite: no write may reach these hosts
  | { mode: "allow-writes-only-to"; hosts: string[] }; // order suite: writes may only reach the declared hosts

/**
 * Stops writes at the browser, by host name (so a redirect from http to https or a changed port cannot slip
 * past). It is a second line behind the environment check: even if the store under test were built against a
 * different API, a write to a host that was not declared (and verified as non-production) is aborted and recorded.
 * The caller asserts the returned list is empty.
 */
export async function installWriteGuard(page: Page, guard: GuardMode) {
  const violations: string[] = [];
  const hosts = new Set(guard.hosts.map(normalizeHost));
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const host = normalizeHost(url.hostname);
    const isWrite = !SAFE_METHODS.has(request.method());
    const forbidden = isWrite && (guard.mode === "block-writes-to" ? hosts.has(host) : !hosts.has(host));
    if (forbidden) {
      violations.push(`${request.method()} ${host}${url.pathname}`);
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });
  return violations;
}
