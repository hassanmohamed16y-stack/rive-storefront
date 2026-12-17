import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";

/** Runs axe-core (local copy, no network) on the current page; returns the violations of the WCAG 2.x A/AA rules. */
export async function axeViolations(page: Page) {
  const source = readFileSync(join(process.cwd(), "node_modules/axe-core/axe.min.js"), "utf8");
  await page.evaluate(source);
  return page.evaluate(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const axe = (window as any).axe;
    const result = await axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    });
    return result.violations.map((v: { id: string; nodes: { target: unknown[] }[] }) => ({
      id: v.id,
      nodes: v.nodes.length,
      targets: v.nodes.map((n) => String(n.target)).slice(0, 3),
    }));
  });
}
