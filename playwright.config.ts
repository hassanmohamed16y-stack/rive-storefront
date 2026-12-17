import { defineConfig, devices } from "@playwright/test";
import { resolveE2eEnv } from "./tests-e2e/support/env.mjs";

// Two suites, chosen with E2E_SUITE:
//   readonly (default)  GET-only smoke checks.
//   orders              places a real test order and uses the admin (see tests-e2e/orders.spec.ts).
// Both only run against a declared non-production target; production hosts are refused for every suite.
const suite = process.env.E2E_SUITE === "orders" ? "orders" : "readonly";

const resolved = resolveE2eEnv(process.env);
if (!resolved.ok) {
  // Names and problems only, never values. No fallback to localhost: a missing URL is a failure.
  throw new Error(`E2E environment is not usable:\n- ${resolved.errors.join("\n- ")}`);
}

export default defineConfig({
  testDir: "./tests-e2e",
  testMatch: suite === "orders" ? "orders.spec.ts" : "readonly.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: [["html", { open: "never" }], ["list"]],
  use: {
    baseURL: resolved.config.storeUrl,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
