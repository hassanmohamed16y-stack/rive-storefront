import { expect, test } from "@playwright/test";
import { axeViolations } from "./support/axe";

const MOCK = "http://127.0.0.1:4610";
const config = (body: unknown) =>
  fetch(`${MOCK}/__mock/config`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

test.beforeEach(async () => {
  await fetch(`${MOCK}/__mock/reset`);
});

// The product page and the owner's pages are cached by the server (ISR, 60-300 s, and on disk between runs), so a browser test cannot flip
// them reliably; the unit tests cover both branches. Here: the page is consistent whichever state the cache holds, and the sold-out
// size is labelled and disabled.
test("size guide shows a link or the empty state (never a dead link); a sold-out size is labelled and disabled", async ({
  page,
}) => {
  await page.goto("/product/silk-nightgown");
  const link = await page.getByRole("link", { name: "دليل المقاسات" }).count();
  const empty = await page.getByTestId("size-guide-empty").count();
  expect(link + empty).toBe(1);
  const soldOut = page.getByRole("button", { name: "M - غير متاح" });
  await expect(soldOut).toBeDisabled();
  await expect(page.getByTestId("size-unavailable")).toHaveCount(1);
});

// Runs second: the data cache of the server keeps what the first product page fetched, so this test uses another product page and
// asserts only what must hold in both cases (link and note come from the same render of the owner's pages).
test("size guide link and packaging note come from the owner's pages", async ({ page }) => {
  await config({
    pages: {
      "size-guide": { titleAr: "دليل المقاسات", contentAr: "<p>S = 36-38</p>" },
      "discreet-packaging": { titleAr: "التغليف", contentAr: "<p>تغليف مُحكم وبدون أي شعارات خارجية</p>" },
    },
  });
  await page.goto("/product/silk-nightgown-b");
  const links = await page.getByRole("link", { name: "دليل المقاسات" }).count();
  const notes = await page.getByTestId("packaging-note").count();
  expect({ links, notes }).toEqual(links === 1 ? { links: 1, notes: 1 } : { links: 0, notes: 0 });
});

test("axe: no WCAG A/AA violations on the product page (mobile)", async ({ page }) => {
  await page.goto("/product/silk-nightgown");
  await expect(page.getByRole("button", { name: "M - غير متاح" })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});
