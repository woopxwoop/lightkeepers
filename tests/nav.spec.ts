import { test, expect, type Page } from "@playwright/test";
import { installApiMocks, PRODUCTION_BUILD } from "./helpers";

// Nav sections (ADR-0017), their pages as tabs, and the phone drawer.

async function gotoHydrated(page: Page, path: string): Promise<void> {
  await installApiMocks(page);
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
}

const primary = (page: Page) =>
  page.getByRole("navigation", { name: "Primary" });

test("desktop shows the sections and no hamburger", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await gotoHydrated(page, "/");

  await expect(primary(page).getByRole("link")).toHaveText([
    "Endgame",
    "Account",
    "Planner",
  ]);
  await expect(page.getByRole("button", { name: "Open menu" })).toBeHidden();
});

const tabs = [
  { path: "/tools/abyss", section: "Endgame", tab: "Abyss" },
  { path: "/tools/stygian", section: "Endgame", tab: "Stygian" },
  { path: "/tools/theater", section: "Endgame", tab: "Theater" },
  { path: "/characters", section: "Account", tab: "Characters" },
  { path: "/inventory", section: "Account", tab: "Inventory" },
  ...(PRODUCTION_BUILD
    ? [{ path: "/history/battles", section: "Account", tab: "Battles" }]
    : [
        { path: "/history/pulls", section: "Account", tab: "History" },
        { path: "/history/battles", section: "Account", tab: "History" },
      ]),
  { path: "/achievements", section: "Account", tab: "Achievements" },
  { path: "/tools/planner", section: "Planner", tab: "Goals" },
  { path: "/tools/audit", section: "Planner", tab: "Audit" },
  { path: "/tools/pulls", section: "Planner", tab: "Pulls" },
];

for (const { path, section, tab } of tabs) {
  test(`${path} is the ${tab} tab of ${section}`, async ({ page }) => {
    await gotoHydrated(page, path);

    await expect(primary(page).locator("[aria-current]")).toHaveText(section);
    await expect(
      page
        .getByRole("navigation", { name: `${section} pages` })
        .locator("[aria-current]"),
    ).toHaveText(tab);
  });
}

/** Every tab bar in the page, hidden ones too: [in the nav bar, visible]. */
const tabBars = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".section-tabs")].map((tabs) => [
      tabs.closest(".nav-bar") !== null,
      tabs.getClientRects().length > 0,
    ]),
  );

for (const { path } of tabs) {
  test(`${path} shows its tabs in the bar from 1280 px, under it below`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoHydrated(page, path);
    expect(await tabBars(page)).toEqual([
      [true, true],
      [false, false],
    ]);
    // The tabs name the page on screen; its heading is for screen readers.
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toHaveCount(1);
    await expect(heading).toHaveClass(/sr-only/);

    // Nothing in the bar touches, and the page doesn't scroll sideways.
    const bar = await page.evaluate(() => {
      const boxes = [
        ".nav-brand",
        ".nav-links",
        ".nav-bar .section-tabs",
        ".nav-end",
      ].map((s) => document.querySelector(s)!.getBoundingClientRect());
      return {
        gaps: boxes.slice(1).map((box, i) => box.left - boxes[i].right),
        sideways: document.documentElement.scrollWidth - innerWidth,
      };
    });
    for (const gap of bar.gaps) expect(gap).toBeGreaterThanOrEqual(8);
    expect(bar.sideways).toBeLessThanOrEqual(0);

    await page.setViewportSize({ width: 1279, height: 800 });
    expect(await tabBars(page)).toEqual([
      [true, false],
      [false, true],
    ]);
  });
}

test("the current section opens no second row while its tabs are in the bar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoHydrated(page, "/characters");
  const nav = primary(page);

  await nav.getByRole("link", { name: "Endgame" }).hover();
  await expect(nav.getByRole("link", { name: "Stygian" })).toBeVisible();
  await nav.getByRole("link", { name: "Account" }).hover();
  await expect(nav.getByRole("link")).toHaveCount(3);

  await page.setViewportSize({ width: 1200, height: 800 });
  await nav.getByRole("link", { name: "Endgame" }).hover();
  await nav.getByRole("link", { name: "Account" }).hover();
  await expect(nav.getByRole("link", { name: "Inventory" })).toBeVisible();
});

test("an open row closes once its section's tabs are in the bar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoHydrated(page, "/characters");
  const nav = primary(page);
  const row = nav.locator(".nav-sub-row");
  await nav.getByRole("link", { name: "Endgame" }).hover();
  await row.getByRole("link", { name: "Stygian" }).click();
  await expect(page).toHaveURL(/\/tools\/stygian/);
  await expect(row).toHaveCount(0);

  // Widening the window moves the tabs into the bar too.
  await page.setViewportSize({ width: 1100, height: 800 });
  await nav.getByRole("link", { name: "Endgame" }).hover();
  await expect(row).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(row).toHaveCount(0);
});

test("the Planner's first page is called Goals", async ({ page }) => {
  await gotoHydrated(page, "/tools/planner");
  await expect(page).toHaveTitle("Goals — Lightkeepers");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Goals");
});

test("hovering a section opens its pages in a second row", async ({ page }) => {
  await gotoHydrated(page, "/");
  const nav = primary(page);

  await nav.getByRole("link", { name: "Planner" }).hover();
  await expect(nav.getByRole("link")).toHaveText([
    "Endgame",
    "Account",
    "Planner",
    "Goals",
    "Audit",
    "Pulls",
  ]);

  // Moving between sections swaps the row; leaving closes it.
  await nav.getByRole("link", { name: "Endgame" }).hover();
  await expect(nav.getByRole("link", { name: "Audit" })).toHaveCount(0);
  await nav.getByRole("link", { name: "Stygian" }).click();
  await expect(page).toHaveURL(/\/tools\/stygian$/);
  await page.mouse.move(640, 600);
  await expect(nav.getByRole("link")).toHaveCount(3);
});

test("keyboard focus opens the second row and Escape closes it", async ({
  page,
}) => {
  await gotoHydrated(page, "/");
  const nav = primary(page);

  await page.getByRole("link", { name: "Lightkeepers", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(nav.getByRole("link", { name: "Abyss" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(nav.getByRole("link", { name: "Abyss" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(nav.getByRole("link")).toHaveCount(3);
});

test("profile menu opens settings and closes on navigation", async ({
  page,
}) => {
  await gotoHydrated(page, "/");
  const trigger = page.getByRole("button", { name: "Profile and settings" });

  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(
    page.getByRole("link", { name: "Desktop app", exact: true }),
  ).toHaveAttribute("href", "/app");
  await page.getByRole("link", { name: "Display", exact: true }).click();
  await expect(page).toHaveURL(/\/settings#display$/);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
});

test("phone drawer has one close button and closes on navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoHydrated(page, "/");

  await page.getByRole("button", { name: "Open menu" }).click();
  const drawer = page.getByRole("dialog", { name: "Navigation menu" });
  await expect(drawer.getByRole("button", { name: /close/i })).toHaveCount(1);
  await expect(drawer.getByRole("link", { name: /^Account/ })).toContainText(
    "Characters, inventory, battles and achievements",
  );

  await drawer.getByRole("link", { name: /^Planner/ }).click();
  await expect(page).toHaveURL(/\/tools\/planner$/);
  await expect(drawer).toHaveCount(0);
});

test("phone drawer slides in instead of jumping", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoHydrated(page, "/");

  // Focusing the close button must not scroll the panel into view mid-slide.
  const opened = await page.evaluate(async () => {
    document.querySelector<HTMLElement>('[aria-label="Open menu"]')!.click();
    await new Promise((done) => setTimeout(done, 150));
    const root = document.querySelector(".modal-root.side")!;
    return {
      focused: root.contains(document.activeElement),
      scrollLeft: root.scrollLeft,
    };
  });
  expect(opened).toEqual({ focused: true, scrollLeft: 0 });
});

test("the nav lighthouse toggles the background", async ({ page }) => {
  await gotoHydrated(page, "/characters");
  const lighthouse = page.getByRole("button", {
    name: "Lighthouse background",
  });

  const before = await lighthouse.getAttribute("aria-pressed");
  const after = before === "true" ? "false" : "true";
  await lighthouse.click();
  await expect(lighthouse).toHaveAttribute("aria-pressed", after);
  await expect(page).toHaveURL(/\/characters$/);
});
