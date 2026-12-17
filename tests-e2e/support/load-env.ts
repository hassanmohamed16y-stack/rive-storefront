import { resolveE2eEnv } from "./env.mjs";

/** The validated E2E environment. Throws (naming variables, never values) when it is not usable. */
export function loadE2eEnv(options: { requireAdmin?: boolean } = {}) {
  const result = resolveE2eEnv(process.env, options);
  if (!result.ok) {
    throw new Error(`E2E environment is not usable:\n- ${result.errors.join("\n- ")}`);
  }
  return result.config;
}
