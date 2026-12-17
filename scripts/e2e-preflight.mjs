#!/usr/bin/env node
// Checks the E2E environment before Playwright starts. Prints variable NAMES and problems only,
// never values. Exit code 1 on any problem.
//   --admin                the admin credentials and ADMIN_URL are required
//   --skip-if-unavailable  for SCHEDULED runs: when there is no target to test (nothing configured, or the
//                          configured site does not answer) say so loudly (::notice, step summary, output
//                          skip=true) and exit 0 so the later steps are skipped. A production host or an
//                          invalid value is NEVER skipped: it still fails.
// Every run needs a declared non-production target (E2E_TARGET_ENV) and refuses production hosts.
import { appendFileSync } from "node:fs";
import { resolveE2eEnv } from "../tests-e2e/support/env.mjs";

const args = new Set(process.argv.slice(2));
const mayskip = args.has("--skip-if-unavailable");
const result = resolveE2eEnv(process.env, { requireAdmin: args.has("--admin") });

function setOutput(skip) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `skip=${skip}\n`);
}

function skipRun(reason) {
  const message = `E2E SKIPPED: ${reason}. Nothing was tested; set the target (see the header of .github/workflows/e2e.yml) to run it.`;
  console.log(`::notice title=E2E skipped::${message}`);
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### E2E: SKIPPED\n${message}\n`);
  setOutput("true");
  process.exit(0);
}

// A problem that only says "not configured yet" (as opposed to a wrong or production value).
const isUnconfigured = (problem) => /is required( but empty or not set)?(\s|\(|$)/.test(problem);

if (!result.ok) {
  if (mayskip && result.errors.every(isUnconfigured)) {
    skipRun(`no test target is configured (${result.errors.map((e) => e.split(" ")[0]).join(", ")} missing)`);
  }
  console.error("E2E preflight FAILED:");
  for (const problem of result.errors) console.error(`  - ${problem}`);
  setOutput("false");
  process.exit(1);
}

if (mayskip) {
  const down = [];
  for (const [name, value] of [
    ["STORE_URL", process.env.STORE_URL],
    ["API_URL", process.env.API_URL],
  ]) {
    try {
      const res = await fetch(value, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(10_000) });
      if (res.status >= 500) down.push(`${name} answered ${res.status}`);
    } catch {
      down.push(`${name} does not answer`);
    }
  }
  if (down.length > 0) skipRun(`the target is not available (${down.join(", ")})`);
}

setOutput("false");
console.log(
  `E2E preflight OK (target: ${result.config.targetEnv}, admin login: ${result.config.hasAdminLogin ? "yes" : "no"})`,
);
