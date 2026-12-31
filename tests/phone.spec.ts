import { test, expect, type Page } from "@playwright/test";
import {
  ABYSS_TEAM_BOTTOM,
  ABYSS_TEAM_TOP,
  installApiMocks,
  PRODUCTION_BUILD,
} from "./helpers";

// Phone-size behaviour: Back closes what's open (ADR-0020), and no page
// scrolls sideways.

test.use({ viewport: { width: 360, height: 780 } });

async function gotoHydrated(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
}

const menuButton = (page: Page) =>
  page.getByRole("button", { name: "Open menu" });
const drawer = (page: Page) =>
  page.getByRole("dialog", { name: "Navigation menu" });

/** A leftover modal entry is stepped over shortly after landing on it. */
async function steppedOffModalEntry(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => history.state?.["lk:modal-depth"] ?? 0))
    .toBe(0);
}

test("Back closes the nav drawer, then leaves the page", async ({ page }) => {
  await installApiMocks(page);
  await gotoHydrated(page, "/settings");
  await gotoHydrated(page, "/tools/abyss");

  await menuButton(page).click();
  await expect(drawer(page)).toBeVisible();
  await page.goBack();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/tools\/abyss$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/settings$/);
});

test("closing the drawer with X adds no extra Back", async ({ page }) => {
  await installApiMocks(page);
  await gotoHydrated(page, "/settings");
  await gotoHydrated(page, "/tools/abyss");

  for (let i = 0; i < 2; i++) {
    await menuButton(page).click();
    await drawer(page).getByRole("button", { name: "Close" }).click();
    await expect(drawer(page)).toHaveCount(0);
  }
  await steppedOffModalEntry(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/settings$/);
});

test("a drawer link navigates and one Back returns", async ({ page }) => {
  await installApiMocks(page);
  await gotoHydrated(page, "/settings");
  await gotoHydrated(page, "/tools/abyss");

  await menuButton(page).click();
  await drawer(page)
    .getByRole("link", { name: /^Planner/ })
    .click();
  await expect(page).toHaveURL(/\/tools\/planner$/);
  await expect(drawer(page)).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(/\/tools\/abyss$/);
  await expect(page.getByText("Best board")).toBeVisible();
  await steppedOffModalEntry(page);

  // The drawer's own entry is stepped over in both directions.
  for (let i = 0; i < 2; i++) {
    await page.goForward();
    await expect(page).toHaveURL(/\/tools\/planner$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Goals");
    await page.goBack();
    await expect(page).toHaveURL(/\/tools\/abyss$/);
    await steppedOffModalEntry(page);
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/settings$/);
});

test("Back closes the farming sheet opened from the drawer", async ({
  page,
}) => {
  await installApiMocks(page);
  await gotoHydrated(page, "/tools/abyss");

  await menuButton(page).click();
  await drawer(page).getByRole("button", { name: "Farm today" }).click();
  const sheet = page.getByRole("dialog", { name: "Farming itinerary" });
  await expect(sheet).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);

  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/tools\/abyss$/);
});

test("reloading with the drawer open adds no extra Back", async ({ page }) => {
  await installApiMocks(page);
  await gotoHydrated(page, "/settings");
  await gotoHydrated(page, "/tools/abyss");

  await menuButton(page).click();
  await expect(drawer(page)).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await expect(drawer(page)).toHaveCount(0);
  await steppedOffModalEntry(page);

  await page.goBack();
  await expect(page).toHaveURL(/\/settings$/);
});

test("Back closes the other-teams sheet on Abyss", async ({ page }) => {
  const spare = {
    ...ABYSS_TEAM_TOP,
    team_key: "test-abyss-spare",
    members: ["Ganyu", "Shenhe", "Mona", "Venti"],
    members_names: ["Ganyu", "Shenhe", "Mona", "Venti"],
    usage_total: 20,
    usage_rate: 20,
  };
  const abyssTeams = [ABYSS_TEAM_TOP, ABYSS_TEAM_BOTTOM, spare];
  await installApiMocks(page, { abyssTeams, allTeamsAbyss: abyssTeams });
  await gotoHydrated(page, "/tools/abyss");

  await page
    .getByRole("button", { name: /^Other teams/ })
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: /^Other teams for/ });
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/tools\/abyss$/);
});

const sideways = (page: Page) =>
  page.evaluate(() => {
    const cards = [...document.querySelectorAll(".hand .card")].map((el) =>
      el.getBoundingClientRect(),
    );
    return {
      page: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      cards: cards.filter((r) => r.left < 0 || r.right > innerWidth).length,
    };
  });

for (const path of [
  "/",
  "/characters",
  "/inventory",
  ...(PRODUCTION_BUILD ? [] : ["/history/pulls"]),
  "/history/battles",
  "/achievements",
  "/app",
  "/tools/abyss",
  "/tools/stygian",
  "/tools/planner",
  "/tools/audit",
  "/tools/pulls",
  "/settings",
]) {
  test(`${path} does not scroll sideways`, async ({ page }) => {
    await installApiMocks(page);
    await gotoHydrated(page, path);
    expect(await sideways(page)).toEqual({ page: 0, cards: 0 });
  });
}

test("the Account tabs fit one row on the narrowest phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await installApiMocks(page);
  await gotoHydrated(page, "/inventory");
  const boxes = await page
    .getByRole("navigation", { name: "Account pages" })
    .getByRole("link")
    .evaluateAll((links) =>
      links.map((link) => {
        const { top, right } = link.getBoundingClientRect();
        return { top, right, wraps: link.getClientRects().length > 1 };
      }),
    );
  expect(boxes).toHaveLength(4);
  expect(new Set(boxes.map((box) => box.top)).size).toBe(1);
  expect(Math.max(...boxes.map((box) => box.right))).toBeLessThanOrEqual(320);
  expect(await sideways(page)).toEqual({ page: 0, cards: 0 });
});

for (const width of [320, 360, 412]) {
  test(`team hands fit a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await installApiMocks(page);
    const characters = ["HuTao", "Yelan", "Zhongli", "Albedo"];
    await page.route("**/api/investment", (route) =>
      route.fulfill({
        json: {
          available_costs: [4],
          teams: [
            {
              version: 1,
              team_key: "test",
              team_name: "Test",
              baseline_cost: 4,
              characters,
              results: [
                {
                  state_key: "b",
                  label: "Baseline",
                  kind: "baseline",
                  cost: 4,
                  dps: 90_000,
                  characters: [],
                },
              ],
            },
          ],
        },
      }),
    );
    await gotoHydrated(page, "/teams");
    await expect(page.locator(".hand .card")).toHaveCount(4);
    expect(await sideways(page)).toEqual({ page: 0, cards: 0 });
  });
}

test("Characters controls stay together", async ({ page }) => {
  await installApiMocks(page);
  await gotoHydrated(page, "/characters");
  const top = async (name: string | RegExp) =>
    (await page.getByRole("button", { name }).first().boundingBox())!.y;

  expect(await top(/^(Ascending|Descending)$/)).toBeCloseTo(
    await top("Filters"),
    0,
  );

  await page.getByRole("button", { name: /Edit roster/ }).click();
  const bar = page.getByRole("region", { name: "Editing roster" });
  const barBox = (await bar.boundingBox())!;
  const done = (await bar.getByRole("button", { name: "Done" }).boundingBox())!;
  // Done fills its own row instead of hanging at the start of one.
  expect(done.width).toBeGreaterThan(barBox.width * 0.85);
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("Back closes a tooltip's details, not the drawer under it", async ({
    page,
  }) => {
    await installApiMocks(page);
    await page.route("**/api/character-kit/**", (route) => {
      const name_id = new URL(route.request().url()).pathname.split("/").pop()!;
      return route.fulfill({
        json: {
          name_id,
          name: name_id,
          element: "Pyro",
          assets: { namecard: "UI_Test" },
        },
      });
    });
    await page.route("**/api/character-summary/**", (route) =>
      route.fulfill({
        json: {
          key: "Test",
          weapons: [{ key: "StaffOfHoma", count: 1 }],
          sets: [],
          main_stats: { sands: [], goblet: [], circlet: [] },
        },
      }),
    );
    await gotoHydrated(page, "/characters");
    await page.locator('[id^="card-"]').first().click();
    const weapon = page.locator(".equip-tile").first();
    await weapon.tap();
    const details = page.locator(".tip-sheet");
    await expect(details).toBeVisible();

    await page.goBack();
    await expect(details).toHaveCount(0);
    await expect(weapon).toBeVisible();

    await page.goBack();
    await expect(weapon).toHaveCount(0);
    await expect(page).toHaveURL(/\/characters$/);
  });
});

test("Characters still works when the browser blocks storage", async ({
  page,
}) => {
  await installApiMocks(page);
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new DOMException("Blocked", "SecurityError");
    };
  });
  await gotoHydrated(page, "/characters");
  await page.getByRole("button", { name: /Edit roster/ }).click();
  await expect(
    page.getByRole("region", { name: "Editing roster" }),
  ).toBeVisible();
});
