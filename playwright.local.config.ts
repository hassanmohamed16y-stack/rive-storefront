import { defineConfig, devices } from "@playwright/test";

// Guest-checkout journey against the LOCAL docker stack (backend/deploy/local-stack.sh up + fixture), never a server.
// Run:  E2E_LOCAL_STACK=1 npm run e2e:local        (hosts rive.test, api.rive.test, admin.rive.test must point to 127.0.0.1)
// It refuses to start for any host that is not a *.test name, so it cannot be pointed at a real site by mistake.
const domain = process.env.RIVE_LOCAL_DOMAIN ?? "rive.test";
if (process.env.E2E_LOCAL_STACK !== "1") throw new Error("E2E_LOCAL_STACK=1 is required (local docker stack only)");
if (!/\.test$/.test(domain)) throw new Error("RIVE_LOCAL_DOMAIN must end in .test");

export default defineConfig({
  testDir: "./tests-e2e-local",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "test-results/local-journey.json" }]],
  use: {
    baseURL: `https://${domain}`,
    ignoreHTTPSErrors: true, // Caddy's own local certificate
    trace: "off",
    screenshot: "only-on-failure",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"] } }],
});
