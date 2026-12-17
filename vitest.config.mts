import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": new URL(".", import.meta.url).pathname,
    },
  },
  test: {
    environment: "node",
    setupFiles: ["./tests-setup/dom-cleanup.ts"],
    include: [
      "lib/__tests__/**/*.test.ts",
      "components/__tests__/**/*.test.tsx",
      "tests-e2e/support/__tests__/**/*.test.ts",
    ],
  },
});
