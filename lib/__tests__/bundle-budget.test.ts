import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { DEFAULT_BUDGET_KB, measureJsGzipKb } from "../../scripts/check-bundle-budget.mjs";

describe("performance budget script", () => {
  it("adds up the gzip size of every .js file, in sub-folders too, and ignores other files", () => {
    const dir = mkdtempSync(join(tmpdir(), "chunks-"));
    try {
      mkdirSync(join(dir, "nested"));
      writeFileSync(join(dir, "a.js"), randomBytes(10 * 1024)); // incompressible: ~10 KB gzip
      writeFileSync(join(dir, "nested", "b.js"), randomBytes(20 * 1024));
      writeFileSync(join(dir, "c.css"), randomBytes(50 * 1024));
      const { kb, files } = measureJsGzipKb(dir);
      expect(files).toBe(2);
      expect(kb).toBeGreaterThan(29);
      expect(kb).toBeLessThan(32);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a missing folder is zero files (the script then exits 2 instead of passing)", () => {
    expect(measureJsGzipKb(join(tmpdir(), "does-not-exist-xyz")).files).toBe(0);
  });

  it("the default budget sits just above what was measured (248.7 KB) so growth is noticed", () => {
    expect(DEFAULT_BUDGET_KB).toBeGreaterThan(248.7);
    expect(DEFAULT_BUDGET_KB).toBeLessThanOrEqual(260);
  });
});
