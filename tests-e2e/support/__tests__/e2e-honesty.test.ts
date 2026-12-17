// Static checks on the E2E sources: they must not be able to "pass" without really running.
import { readFileSync, readdirSync } from "node:fs";
import { execFile, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..", "..");
const read = (relative: string) => readFileSync(join(root, relative), "utf8");
const specs = readdirSync(join(root, "tests-e2e")).filter((f) => f.endsWith(".spec.ts"));

describe("E2E suites cannot pass silently", () => {
  it("finds the suites (readonly and orders)", () => {
    expect(specs.sort()).toEqual(["orders.spec.ts", "readonly.spec.ts"]);
  });

  it.each(specs)("%s has no silent early return, no console 'Skipping' note and no localhost fallback", (file) => {
    const source = read(`tests-e2e/${file}`);
    expect(source).not.toMatch(/^\s*return;\s*$/m);
    expect(source).not.toMatch(/Skipping/);
    expect(source).not.toMatch(/\|\|\s*["']https?:\/\/localhost/);
    expect(source).not.toMatch(/process\.env\.(API_URL|STORE_URL|ADMIN_URL)\s*\|\|/);
  });

  it("every test.skip states a reason", () => {
    for (const file of specs) {
      const source = read(`tests-e2e/${file}`);
      for (const call of source.match(/test\.skip\([^;]*\);/g) ?? []) {
        expect(call, `${file}: ${call}`).toMatch(/,\s*["'`]/);
      }
    }
  });

  it("the admin test is a declared skip, never a bare return", () => {
    const source = read("tests-e2e/orders.spec.ts");
    expect(source).toMatch(/test\.skip\(!env\.hasAdminLogin,/);
    expect(source).toMatch(/expect\(createdOrderNumber,/);
  });

  it("the public API list does not include the admin-only /health", () => {
    expect(read("tests-e2e/readonly.spec.ts")).not.toMatch(/endpoints = \[[^\]]*\/api\/v1\/health/);
  });

  it("the order suite never touches the card option (Paymob stays out of E2E)", () => {
    const source = read("tests-e2e/orders.spec.ts").replace(/^\s*\/\/.*$/gm, "");
    expect(source).not.toMatch(/onlineLabel|"ONLINE"|paymob|payment\/create-checkout-session/i);
    expect(source).toMatch(/codLabel/);
  });

  it("the order suite is only loaded when asked for, and writes only to declared hosts", () => {
    const config = read("playwright.config.ts");
    expect(config).toMatch(/resolveE2eEnv\(process\.env\)/);
    expect(config).toMatch(/testMatch: suite === "orders" \? "orders\.spec\.ts" : "readonly\.spec\.ts"/);
    expect(read("tests-e2e/orders.spec.ts")).toMatch(/allow-writes-only-to/);
    expect(read("tests-e2e/orders.spec.ts")).toMatch(/isProductionHost\(new URL\(page\.url\(\)\)\.hostname/);
    expect(read("tests-e2e/readonly.spec.ts")).toMatch(/block-writes-to/);
  });
});

describe("the CI build stub cannot pass for the backend", () => {
  it("marks every response and is used only by the build step", () => {
    expect(read("scripts/ci-stub-api.mjs")).toMatch(/setHeader\("x-ci-stub", "build-only"\)/);
    expect(read("tests-e2e/readonly.spec.ts")).toMatch(/x-ci-stub/);
    const ci = read(".github/workflows/ci.yml");
    expect(ci).not.toMatch(/playwright|e2e/i);
    expect(ci.match(/ci-stub-api/g)?.length).toBe(1);
  });
});

describe("e2e-preflight script", () => {
  const run = (env: Record<string, string>, args: string[] = []) =>
    spawnSync(process.execPath, [join(root, "scripts/e2e-preflight.mjs"), ...args], {
      env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv,
      encoding: "utf8",
    });

  it("fails and names the empty variables, without values", () => {
    const result = run({ STORE_URL: "", API_URL: "", E2E_TARGET_ENV: "staging" }, ["--admin"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("STORE_URL is required");
    expect(result.stderr).toContain("API_URL is required");
    expect(result.stderr).toContain("E2E_ADMIN_PASSWORD is required");
  });

  it("passes with a complete staging environment and does not print values", () => {
    const result = run(
      {
        STORE_URL: "https://staging.riveeg.com",
        API_URL: "https://api-staging.riveeg.com",
        ADMIN_URL: "https://admin-staging.riveeg.com",
        E2E_ADMIN_EMAIL: "e2e@example.test",
        E2E_ADMIN_PASSWORD: "very-secret-value",
        E2E_TARGET_ENV: "staging",
      },
      ["--admin"],
    );
    expect(result.status).toBe(0);
    expect(result.stdout + result.stderr).not.toContain("very-secret-value");
    expect(result.stdout + result.stderr).not.toContain("riveeg.com");
  });

  it("refuses a production host, read-only runs included, even with E2E_TARGET_ENV=staging", () => {
    const result = run({
      STORE_URL: "https://riveeg.com",
      API_URL: "https://api.riveeg.com",
      E2E_TARGET_ENV: "staging",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("STORE_URL points at a production host");
    expect(result.stderr).toContain("API_URL points at a production host");
  });

  it("refuses a run whose target is not declared", () => {
    const result = run({ STORE_URL: "https://staging.riveeg.com", API_URL: "https://api-staging.riveeg.com" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("E2E_TARGET_ENV is required");
  });
});

describe("e2e-preflight --skip-if-unavailable (scheduled runs only)", () => {
  const run = promisify(execFile);
  const preflight = join(root, "scripts/e2e-preflight.mjs");
  const exec = async (env: Record<string, string>, args: string[]) => {
    const out = join(mkdtempSync(join(tmpdir(), "pf-")), "gh-output");
    writeFileSync(out, "");
    try {
      const r = await run(process.execPath, [preflight, ...args], {
        env: { PATH: process.env.PATH ?? "", GITHUB_OUTPUT: out, ...env } as unknown as NodeJS.ProcessEnv,
        encoding: "utf8",
      });
      return { code: 0, text: r.stdout + r.stderr, output: readFileSync(out, "utf8") };
    } catch (e) {
      const err = e as { code: number; stdout: string; stderr: string };
      return { code: err.code, text: err.stdout + err.stderr, output: readFileSync(out, "utf8") };
    }
  };
  const FLAG = "--skip-if-unavailable";

  it("a target that is not configured is skipped with a visible notice, not failed", async () => {
    const r = await exec({}, [FLAG]);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/SKIPPED/);
    expect(r.text).toContain("::notice");
    expect(r.output).toContain("skip=true");
  });

  it("a production host is still a hard failure, flag or not", async () => {
    const r = await exec(
      { STORE_URL: "https://riveeg.com", API_URL: "https://api.riveeg.com", E2E_TARGET_ENV: "staging" },
      [FLAG],
    );
    expect(r.code).toBe(1);
    expect(r.text).toContain("points at a production host");
    expect(r.output).not.toContain("skip=true");
  });

  it("a configured target that does not answer is skipped, and one that answers runs", async () => {
    const down = await exec(
      { STORE_URL: "http://127.0.0.1:1", API_URL: "http://127.0.0.1:1", E2E_TARGET_ENV: "local" },
      [FLAG],
    );
    expect(down.code).toBe(0);
    expect(down.text).toMatch(/SKIPPED/);
    expect(down.output).toContain("skip=true");

    const server = createServer((_req, res) => res.end("ok"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const up = await exec({ STORE_URL: url, API_URL: url, E2E_TARGET_ENV: "local" }, [FLAG]);
      expect(up.code).toBe(0);
      expect(up.text).toContain("preflight OK");
      expect(up.output).toContain("skip=false");
    } finally {
      server.close();
    }
  });

  it("without the flag a missing configuration still fails (manual runs stay strict)", async () => {
    const r = await exec({}, []);
    expect(r.code).toBe(1);
  });

  it("only the scheduled run passes the flag, and the later steps wait for the preflight answer", () => {
    const wf = read(".github/workflows/e2e.yml");
    expect(wf).toMatch(/github\.event_name == 'schedule' && '--skip-if-unavailable'/);
    expect(wf).toMatch(/id: preflight/);
    expect(wf).toMatch(/steps\.preflight\.outputs\.skip != 'true'/);
  });
});
