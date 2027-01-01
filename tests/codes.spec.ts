import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import type { CodesFile } from "../src/lib/codes/redemption-codes";
import { installApiMocks } from "./helpers";

// The Codes button and sheet (ADR-0046). Nothing here may reach the official
// redeem page or the wiki: `openCodes` blocks both and the last hook checks.

const example = JSON.parse(
  readFileSync(
    new URL("../src/lib/codes/redemption-codes.example.json", import.meta.url),
    "utf8",
  ),
) as CodesFile;

const NOW = new Date("2026-12-28T22:40:00Z");
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

let outside: string[] = [];
test.beforeEach(async ({ context, page }) => {
  outside = [];
  await context.route(/hoyoverse\.com|fandom\.com|seria\.moe/, (route) => {
    outside.push(route.request().url());
    return route.abort();
  });
  await page.clock.setFixedTime(NOW);
});
test.afterEach(() => expect(outside).toEqual([]));

type Answer = CodesFile | number;

/** Opens a page whose codes answer is `answer()`; icons in `missing` 404. */
async function visit(
  page: Page,
  answer: () => Answer = () => example,
  missing: string[] = [],
) {
  await installApiMocks(page);
  await page.route("**/genshin/ui/UI_ItemIcon_*", (route) =>
    missing.some((icon) => route.request().url().includes(icon))
      ? route.fulfill({ status: 404 })
      : route.fulfill({ contentType: "image/png", body: PIXEL }),
  );
  await page.route("**/api/codes", (route) => {
    const body = answer();
    return typeof body === "number"
      ? route.fulfill({ status: body })
      : route.fulfill({ json: body });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
}

const sheet = (page: Page) => page.getByRole("dialog", { name: "Codes" });
const open = (page: Page) =>
  page.getByRole("button", { name: "Codes", exact: true }).click();
const copyButtons = (page: Page) =>
  sheet(page).getByRole("button", { name: /^Copy / });

test("lists codes with Primogems first, rewards and the redeem link", async ({
  page,
}) => {
  await visit(page);
  await open(page);

  await expect(copyButtons(page)).toHaveText([
    "TSARITSASCALLTOARMS",
    "BDDXLL2RKD9S",
    "QYJWFB784MFL",
    "PJ2KEBRAYSRM",
    "HAPPYNEWYEAR",
    "ULBBS93Q1I7R",
    "AMONGSNEZHNAYA",
    "GS73XIABBB",
    "ANASTASYA",
  ]);
  const first = sheet(page).locator(".codes > li").first();
  await expect(first).toContainText(/Ends Jan 1[56]/);
  await expect(first.getByRole("img", { name: "Primogem" })).toBeVisible();
  await expect(first).toContainText("20,000");
  const link = first.getByRole("link", { name: "Redeem TSARITSASCALLTOARMS" });
  await expect(link).toHaveAttribute(
    "href",
    "https://genshin.hoyoverse.com/en/gift?code=TSARITSASCALLTOARMS",
  );
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(sheet(page)).toContainText("Updated 40 min ago");
});

test("clicking a code copies it", async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await visit(page);
  await open(page);

  await copyButtons(page).first().click();
  await expect(sheet(page).getByText("Copied")).toBeAttached();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "TSARITSASCALLTOARMS",
  );
});

test("says so when a code can't be copied", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("blocked"));
  });
  await visit(page);
  await open(page);
  await copyButtons(page).first().click();
  await expect(sheet(page).getByText("Couldn’t copy")).toBeVisible();
});

test("a missing icon becomes the item's name", async ({ page }) => {
  await visit(page, () => example, ["108907"]);
  await open(page);

  await expect(sheet(page).getByText("Hoarfrost Soup")).toBeVisible();
  await expect(
    sheet(page).getByRole("img", { name: "Grace of Everwinter" }),
  ).toBeVisible();
  const broken = await sheet(page)
    .locator("img")
    .evaluateAll(
      (images) =>
        images.filter(
          (img) =>
            (img as HTMLImageElement).complete &&
            !(img as HTMLImageElement).naturalWidth,
        ).length,
    );
  expect(broken).toBe(0);
});

test("shared claims, one region and unknown rewards", async ({ page }) => {
  const [base] = example.codes;
  await visit(page, () => ({
    ...example,
    codes: [
      { ...base, codes: ["ONE1", "TWO2"], endsAt: null },
      { ...base, codes: ["ASIA3"], region: "asia", rewards: null },
    ],
  }));
  await open(page);

  const rows = sheet(page).locator(".codes > li");
  await expect(rows.nth(1).getByText("or", { exact: true })).toBeVisible();
  await expect(rows.nth(1).getByRole("link")).toHaveCount(2);
  await expect(rows.nth(0)).toContainText(/ASIA3.*Asia only · Ends/s);
  await expect(rows.nth(0).getByRole("img")).toHaveCount(0);
});

test("no codes, a failure with a retry, and a file two days old", async ({
  page,
}) => {
  let answer: Answer = { format: 1, updatedAt: null, codes: [] };
  await visit(page, () => answer);
  await open(page);
  await expect(sheet(page)).toContainText("No codes right now");
  await expect(sheet(page)).not.toContainText("Updated");

  // An earlier empty answer must not hide that this load failed.
  answer = 502;
  await page.keyboard.press("Escape");
  await open(page);
  await expect(
    sheet(page).getByRole("button", { name: "Try again" }),
  ).toBeVisible();

  answer = { ...example, updatedAt: "2026-12-26T22:40:00.000Z" };
  await page.keyboard.press("Escape");
  await open(page);
  await expect(sheet(page).getByRole("alert")).toContainText(
    "Couldn’t load codes",
  );
  await expect(copyButtons(page)).toHaveCount(0);

  answer = 502;
  await sheet(page).getByRole("button", { name: "Try again" }).click();
  await expect(sheet(page).getByRole("alert")).toBeVisible();

  answer = example;
  await sheet(page).getByRole("button", { name: "Try again" }).click();
  await expect(copyButtons(page)).toHaveCount(9);
});

test("the nav fits at 1024 px", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await visit(page);

  const nav = await page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>(".nav-bar")!;
    const end = document.querySelector(".nav-end")!;
    const boxes = [".nav-brand", 'nav[aria-label="Primary"]', ".nav-end"].map(
      (part) => bar.querySelector(part)!.getBoundingClientRect(),
    );
    const buttons = [...end.querySelectorAll(".nav-farm")];
    return {
      sideways: document.documentElement.scrollWidth - innerWidth,
      gaps: boxes.slice(1).map((box, i) => box.left - boxes[i].right),
      right: innerWidth - boxes[2].right,
      heights: new Set(buttons.map((b) => b.getBoundingClientRect().height))
        .size,
      oneLine: buttons.every((b) => b.getBoundingClientRect().height < 48),
    };
  });
  expect(nav.sideways).toBeLessThanOrEqual(0);
  for (const gap of nav.gaps) expect(gap).toBeGreaterThanOrEqual(8);
  expect(nav.right).toBeGreaterThanOrEqual(0);
  expect(nav).toMatchObject({ heights: 1, oneLine: true });
});

for (const width of [320, 390]) {
  test(`phone at ${width} px: opens from the menu and fits`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 740 });
    // Without icons the item names take the most room. The longest code fits.
    const longest = { ...example.codes[0], codes: ["W".repeat(30)] };
    await visit(
      page,
      () => ({ ...example, codes: [longest, ...example.codes] }),
      ["UI_ItemIcon_1"],
    );
    await page.getByRole("button", { name: "Open menu" }).click();
    const drawer = page.getByRole("dialog", { name: "Navigation menu" });
    await drawer.getByRole("button", { name: "Codes" }).click();
    await expect(drawer).toHaveCount(0);
    await expect(copyButtons(page)).toHaveCount(10);

    const outOfBounds = await sheet(page).evaluate((panel) =>
      [...panel.querySelectorAll(".codes *")]
        .filter((el) => {
          const box = el.getBoundingClientRect();
          return box.width > 0 && (box.right > innerWidth || box.left < 0);
        })
        .map((el) => el.outerHTML.slice(0, 80)),
    );
    expect(outOfBounds).toEqual([]);

    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
  });
}

test("every real code stays on one line, down to 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await visit(page);
  await page.getByRole("button", { name: "Open menu" }).click();
  await open(page);
  await expect(copyButtons(page)).toHaveCount(9);
  const lines = await sheet(page)
    .locator(".text")
    .evaluateAll((codes) =>
      codes.map((code) => {
        const range = document.createRange();
        range.selectNodeContents(code);
        const tops = [...range.getClientRects()].map((r) => Math.round(r.top));
        return new Set(tops).size;
      }),
    );
  expect(lines).toEqual(Array(9).fill(1));
});

test("text follows the size rule", async ({ page }) => {
  await visit(page);
  await open(page);
  await expect(copyButtons(page)).toHaveCount(9);

  // ADR-0012: under 18px neutral white, otherwise warm.
  const wrong = await sheet(page).evaluate((panel) => {
    const found: string[] = [];
    for (const el of panel.querySelectorAll("*")) {
      const own = [...el.childNodes].some(
        (node) => node.nodeType === 3 && node.textContent!.trim(),
      );
      if (!own) continue;
      const { color, fontSize } = getComputedStyle(el);
      const [r, , b] = color.match(/[\d.]+/g)!.map(Number);
      const warm = r - b >= 8;
      if (warm !== parseFloat(fontSize) >= 18)
        found.push(`${fontSize} ${color} ${el.textContent}`);
    }
    return found;
  });
  expect(wrong).toEqual([]);
});

const only = (...names: string[]) => ({
  ...example,
  codes: example.codes.filter(({ codes }) => names.includes(codes[0])),
});
const without = (...names: string[]) => ({
  ...example,
  codes: example.codes.filter(({ codes }) => !names.includes(codes[0])),
});
/** The idle check of a first visit has stored its codes. */
const firstCheck = (page: Page) =>
  page.waitForFunction(() => localStorage.getItem("knownRedemptionCodes"));
const codesButton = (page: Page) =>
  page.locator(".nav-end").getByRole("button", { name: /^Codes/ });

test("a first visit marks nothing, a later code does until it is seen", async ({
  page,
}) => {
  let answer: Answer = without("BDDXLL2RKD9S", "ANASTASYA");
  await visit(page, () => answer);
  await firstCheck(page);
  const button = codesButton(page);
  await expect(button).toHaveAccessibleName("Codes");
  await expect(button.locator(".mark")).toHaveCount(0);

  // Never opened the sheet: the codes of the first visit are the start.
  answer = without("BDDXLL2RKD9S");
  await page.reload();
  await expect(button).toHaveAccessibleName("Codes, new code");
  await expect(button.locator("span.mark")).toBeVisible();

  const width = (await button.boundingBox())!.width;
  answer = example;
  await page.reload();
  await expect(button).toHaveAccessibleName(
    "Codes, 2 new codes, Primogems included",
  );
  await expect(button.locator("img.mark")).toBeVisible();
  expect((await button.boundingBox())!.width).toBe(width);

  // A sheet that couldn't load showed nothing, so the mark stays.
  answer = 502;
  await button.click();
  await expect(sheet(page).getByRole("alert")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button.locator("img.mark")).toBeVisible();

  answer = example;
  await button.click();
  await expect(copyButtons(page).nth(0)).toHaveText("BDDXLL2RKD9S");
  await expect(copyButtons(page).nth(1)).toHaveText("ANASTASYA");
  await expect(sheet(page).getByText("New", { exact: true })).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(button).toHaveAccessibleName("Codes");
  await expect(button.locator(".mark")).toHaveCount(0);

  // Another tab, since closing the sheet still steps back in this one.
  const later = await page.context().newPage();
  const checked = later.waitForResponse("**/api/codes");
  await visit(later);
  await checked;
  await expect(codesButton(later)).toHaveAccessibleName("Codes");
  await codesButton(later).click();
  await expect(copyButtons(later)).toHaveCount(9);
  await expect(sheet(later).getByText("New", { exact: true })).toHaveCount(0);
});

test("on a phone the menu button and its Codes row carry the mark", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let answer: Answer = without("BDDXLL2RKD9S");
  await visit(page, () => answer);
  await firstCheck(page);
  const menu = page.getByRole("button", { name: /^Open menu/ });
  await expect(menu).toHaveAccessibleName("Open menu");
  answer = example;
  await page.reload();
  await expect(menu).toHaveAccessibleName(
    "Open menu, new code, Primogems included",
  );
  await expect(menu.locator("img.mark")).toBeVisible();
  await menu.click();
  const row = page
    .getByRole("dialog", { name: "Navigation menu" })
    .getByRole("button", { name: "Codes, new code, Primogems included" });
  await expect(row.locator("img.mark")).toBeVisible();
  await row.click();
  await expect(copyButtons(page)).toHaveCount(9);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAccessibleName("Open menu");
});

test("an icon that won't load becomes the dot", async ({ page }) => {
  let answer: Answer = only("ANASTASYA");
  await visit(page, () => answer, ["UI_ItemIcon_201"]);
  await firstCheck(page);
  answer = only("ANASTASYA", "BDDXLL2RKD9S");
  await page.reload();
  await expect(codesButton(page).locator("span.mark")).toBeVisible();
});

test("the page loads before it asks for codes, and its HTML has no mark", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.addEventListener("load", () => {
      (window as unknown as { loaded: boolean }).loaded = true;
    });
    const fetch = window.fetch;
    window.fetch = (...args) => {
      if (String(args[0]).includes("/api/codes"))
        (window as unknown as { first: boolean }).first = !!(
          window as unknown as { loaded?: boolean }
        ).loaded;
      return fetch(...args);
    };
  });
  await visit(page);
  await firstCheck(page);
  const loadedFirst = await page.evaluate(
    () => (window as unknown as { first: boolean }).first,
  );
  expect(loadedFirst).toBe(true);
  const html = await (await page.request.get("/")).text();
  expect(html).toContain('aria-label="Codes"');
  expect(html).not.toMatch(/new code|class="mark/);
});
