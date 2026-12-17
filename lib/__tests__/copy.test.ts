import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { COPY } from "@/lib/copy";

describe("lib/copy.ts claims validation", () => {
  it("does not contain unverified claims or forbidden terms in lib/copy.ts file content", () => {
    const copyFilePath = path.resolve(process.cwd(), "lib/copy.ts");
    const fileContent = fs.readFileSync(copyFilePath, "utf-8");

    const forbiddenTerms = ["14 يوم", "48", "فرنسي", "100%"];

    for (const term of forbiddenTerms) {
      expect(fileContent, `lib/copy.ts should not contain '${term}'`).not.toContain(term);
    }
  });

  it("does not contain unverified claims or forbidden terms in COPY object values", () => {
    const stringifiedCopy = JSON.stringify(COPY);
    const forbiddenTerms = ["14 يوم", "48", "فرنسي", "100%", "استبدال", "معاينة", "تغليف", "فروع"];

    for (const term of forbiddenTerms) {
      expect(stringifiedCopy, `COPY object should not contain '${term}'`).not.toContain(term);
    }
  });
});
