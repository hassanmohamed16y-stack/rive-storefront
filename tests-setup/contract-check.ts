/**
 * Verifies the shared Backend/Storefront contract artifacts (contracts/MANIFEST.json + the contract files).
 * Strict: a missing Backend contract is a PROBLEM unless ALLOW_MISSING_BACKEND_CONTRACT=1 says otherwise (a local run without a Backend; never CI).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface ContractCheck {
  ok: boolean;
  problems: string[];
  warnings: string[];
}

const sha256 = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");

function readManifest(dir: string): Record<string, { version: number; sha256: string }> | null {
  const f = join(dir, "contracts/MANIFEST.json");
  if (!existsSync(f)) return null;
  try {
    return (JSON.parse(readFileSync(f, "utf8")) as { contracts: Record<string, { version: number; sha256: string }> })
      .contracts;
  } catch {
    return null;
  }
}

export function checkContractPair(
  storeDir: string,
  backendDir: string | null,
  env: Record<string, string | undefined>,
  name = "product-list.contract.json",
): ContractCheck {
  const problems: string[] = [];
  const warnings: string[] = [];
  const mine = readManifest(storeDir);
  const myFile = join(storeDir, "contracts", name);
  if (!mine || !mine[name]) problems.push("storefront contracts/MANIFEST.json is missing or has no entry for " + name);
  else if (!existsSync(myFile)) problems.push("storefront contract file is missing: " + name);
  else if (sha256(myFile) !== mine[name].sha256)
    problems.push("storefront contract file does not match its MANIFEST sha256 (changed without a version bump?)");

  if (!backendDir) {
    if (env.ALLOW_MISSING_BACKEND_CONTRACT === "1")
      warnings.push("Backend contract not checked (ALLOW_MISSING_BACKEND_CONTRACT=1)");
    else
      problems.push(
        "Backend contract not found: set RIVE_BACKEND_DIR to the Backend checkout (or ALLOW_MISSING_BACKEND_CONTRACT=1 for a local run without it)",
      );
    return { ok: problems.length === 0, problems, warnings };
  }
  const theirs = readManifest(backendDir);
  const theirFile = join(backendDir, "contracts", name);
  if (!theirs || !theirs[name]) problems.push("Backend contracts/MANIFEST.json is missing or has no entry for " + name);
  else if (!existsSync(theirFile)) problems.push("Backend contract artifact is missing: " + name);
  else {
    if (sha256(theirFile) !== theirs[name].sha256)
      problems.push("Backend contract file does not match its own MANIFEST");
    if (mine?.[name] && theirs[name].version !== mine[name].version)
      problems.push(`contract version differs: storefront ${mine[name].version}, Backend ${theirs[name].version}`);
    if (mine?.[name] && theirs[name].sha256 !== mine[name].sha256)
      problems.push("contract hash differs between the storefront and the Backend");
    if (existsSync(myFile) && readFileSync(myFile, "utf8") !== readFileSync(theirFile, "utf8"))
      problems.push("contract content differs between the storefront and the Backend");
  }
  return { ok: problems.length === 0, problems, warnings };
}
