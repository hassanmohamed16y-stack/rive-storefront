// The contract check itself: it must FAIL in every situation where the two repositories could have drifted. Temp directories only.
import { afterEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkContractPair } from "../../tests-setup/contract-check";

const NAME = "product-list.contract.json";
const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const dirs: string[] = [];
function repo(content: string | null, manifest: { version: number; sha256?: string } | null): string {
  const d = mkdtempSync(join(tmpdir(), "contract-"));
  dirs.push(d);
  mkdirSync(join(d, "contracts"));
  if (content !== null) writeFileSync(join(d, "contracts", NAME), content);
  if (manifest)
    writeFileSync(
      join(d, "contracts/MANIFEST.json"),
      JSON.stringify({
        contracts: {
          [NAME]: { version: manifest.version, sha256: manifest.sha256 ?? (content === null ? "x" : sha(content)) },
        },
      }),
    );
  return d;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe("checkContractPair", () => {
  const A = '{"a":1}\n';
  it("C-01 identical artifacts and versions pass", () => {
    expect(checkContractPair(repo(A, { version: 1 }), repo(A, { version: 1 }), {})).toMatchObject({
      ok: true,
      problems: [],
    });
  });
  it("C-02 a different contract fails (content and hash)", () => {
    const r = checkContractPair(repo(A, { version: 1 }), repo('{"a":2}\n', { version: 1 }), {});
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/hash differs/);
    expect(r.problems.join(" ")).toMatch(/content differs/);
  });
  it("C-03 a different version fails even with the same content", () => {
    const r = checkContractPair(repo(A, { version: 1 }), repo(A, { version: 2 }), {});
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/version differs/);
  });
  it("C-04 a missing Backend checkout FAILS by default", () => {
    const r = checkContractPair(repo(A, { version: 1 }), null, {});
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/Backend contract not found/);
  });
  it("C-05 only ALLOW_MISSING_BACKEND_CONTRACT=1 turns that into a warning", () => {
    expect(checkContractPair(repo(A, { version: 1 }), null, { ALLOW_MISSING_BACKEND_CONTRACT: "1" })).toMatchObject({
      ok: true,
      warnings: [expect.stringContaining("not checked")],
    });
    expect(checkContractPair(repo(A, { version: 1 }), null, { ALLOW_MISSING_BACKEND_CONTRACT: "yes" }).ok).toBe(false);
  });
  it("C-06 a missing Backend artifact or manifest fails", () => {
    expect(checkContractPair(repo(A, { version: 1 }), repo(null, { version: 1 }), {}).problems.join(" ")).toMatch(
      /artifact is missing/,
    );
    expect(checkContractPair(repo(A, { version: 1 }), repo(A, null), {}).problems.join(" ")).toMatch(
      /MANIFEST.json is missing/,
    );
  });
  it("C-07 a contract file edited without updating its manifest fails on either side", () => {
    const edited = repo('{"a":9}\n', { version: 1, sha256: sha(A) });
    expect(checkContractPair(edited, repo(A, { version: 1 }), {}).problems.join(" ")).toMatch(
      /storefront contract file does not match/,
    );
    expect(checkContractPair(repo(A, { version: 1 }), edited, {}).problems.join(" ")).toMatch(
      /Backend contract file does not match/,
    );
  });
  it("C-08 a missing storefront artifact fails", () => {
    expect(checkContractPair(repo(null, { version: 1 }), repo(A, { version: 1 }), {}).ok).toBe(false);
  });
});
