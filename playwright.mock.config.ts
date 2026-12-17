import { defineConfig, devices } from "@playwright/test";

// Browser tests against the storefront build and scripts/mock-api.mjs (no real backend, no real services).
// Build first:  NEXT_PUBLIC_API_URL=http://127.0.0.1:4610 npx next build
// Run:          npx playwright test -c playwright.mock.config.ts --trace off
// The mock follows the contract files, so a pass here is UNCONFIRMED against the real backend.
const STORE = "http://127.0.0.1:3100";
const MOCK = "http://127.0.0.1:4610";

export default defineConfig({
  testDir: "./tests-e2e-mock",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: STORE,
    // In production mode the guest gateway insists on a visitor address, which a reverse proxy would add.
    extraHTTPHeaders: { "x-forwarded-for": "203.0.113.9" },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"] } }],
  webServer: [
    { command: "node scripts/mock-api.mjs 4610", url: `${MOCK}/__mock/state`, reuseExistingServer: false },
    {
      command: "npx next start -p 3100 -H 127.0.0.1",
      url: STORE,
      reuseExistingServer: false,
      env: {
        NEXT_PUBLIC_API_URL: MOCK,
        API_INTERNAL_URL: MOCK,
        NEXT_PUBLIC_SITE_URL: STORE,
        SITE_URL: STORE,
        GUEST_SESSION_SECRET: "e2e-".padEnd(40, "x"),
      },
    },
  ],
});
