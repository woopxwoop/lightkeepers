import { test, expect, type Page } from "@playwright/test";
import { e2eTheaterSeasons } from "../src/lib/e2e/fixtures";
import { installApiMocks, THEATER_NOW } from "./helpers";

// Imaginarium Theater: cast, difficulty and season switches, acts on phones.

test.beforeEach(({ page }) => page.clock.install({ time: THEATER_NOW }));

const LEVELS = { Furina: 90, Hutao: 60, Kazuha: 80 };

/**
 * A saved guest roster: one ready Hydro, one Pyro to level, one Anemo.
 * Level 0 saves an owned character with no level set.
 */
async function openTheater(
  page: Page,
  path = "/tools/theater",
  levels: Record<string, number> = LEVELS,
) {
  await installApiMocks(page);
  await page.addInitScript((owned) => {
    const progress = (level: number) => ({
      level,
      ascension: 4,
      constellation: 0,
      talents: { normal: 1, skill: 1, burst: 1 },
      weapon: null,
    });
    localStorage.setItem(
      "charactersOwned",
      JSON.stringify(
        [
          "Hutao",
          "Yelan",
          "Zhongli",
          "Albedo",
          "RaidenShogun",
          "Kazuha",
          "Bennett",
          "Xiangling",
          "Furina",
          "Neuvillette",
          "Xingqiu",
          "Nahida",
          "Vesna",
        ].map((name_id) => ({
          name_id,
          isOwned: name_id in owned,
          progress: owned[name_id] ? progress(owned[name_id]) : null,
        })),
      ),
    );
  }, levels);
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "Acts", exact: true }),
  ).toBeVisible();
}

const cast = (page: Page) => page.getByRole("region", { name: "Your cast" });
const difficulty = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Difficulty" })
    .getByRole("button", { name: new RegExp(`^${name}`) });

test("shows who can join and who needs levels", async ({ page }) => {
  await openTheater(page);

  // Opens on the hardest difficulty this roster can enter.
  await expect(difficulty(page, "Easy")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(cast(page)).toContainText("3 ready");
  await expect(cast(page)).not.toContainText("more to enter");
  // Under the maximum, so a friend's character still fits.
  await expect(cast(page)).toContainText("1 can be borrowed");

  await difficulty(page, "Lunar").click();
  await expect(page).toHaveURL(/mode=lunar/);
  // One trial and Furina, of five. A friend's character is offered, not counted.
  await expect(
    cast(page).getByRole("img", { name: "2 ready, 5 to enter, 7 max" }),
  ).toBeVisible();
  await expect(cast(page)).toContainText("3 more to enter");
  await expect(cast(page)).toContainText("1 can be borrowed");
  await expect(cast(page)).toContainText("60 → 70");
  await cast(page).getByRole("button", { name: "See cast" }).click();
  await expect(cast(page).getByRole("link", { name: /Furina/ })).toBeVisible();
  await expect(cast(page).getByRole("link", { name: /Kazuha/ })).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Arcana Challenges" }),
  ).toContainText("Geo bursts");
});

test("one short is enough with a friend's character", async ({ page }) => {
  await openTheater(page, "/tools/theater?mode=easy", {
    Furina: 90,
    Hutao: 50,
  });
  await expect(difficulty(page, "Easy")).toContainText("+ friend");
  await expect(cast(page)).toContainText("Borrow 1 to enter");
  await expect(cast(page)).toContainText("Or level up 1");
  await expect(cast(page)).not.toContainText("more to enter");
});

test("characters with no level set count as ready", async ({ page }) => {
  await openTheater(page, "/tools/theater?mode=lunar", {
    Furina: 90,
    Hutao: 60,
    Yelan: 0,
    Xingqiu: 0,
    Bennett: 0,
  });
  await expect(cast(page)).toContainText("5 ready");
  await expect(cast(page)).not.toContainText("more to enter");
  await expect(cast(page)).toContainText("3 assumed leveled");
  await cast(page).getByRole("button", { name: "See cast" }).click();
  await expect(
    cast(page).getByRole("heading", { name: "Level not set" }),
  ).toBeVisible();
  await expect(cast(page).getByRole("link", { name: /Yelan/ })).toHaveCount(1);
});

test("next season has its own cast", async ({ page }) => {
  await openTheater(page, "/tools/theater?mode=lunar");

  await page
    .getByRole("group", { name: "Season" })
    .getByRole("button", { name: /Next/ })
    .click();
  await expect(page).toHaveURL(/season=next/);
  await expect(page.getByText(/^Starts in/)).toBeVisible();
  await cast(page).getByRole("button", { name: "See cast" }).click();
  await expect(cast(page).getByRole("link", { name: /Kazuha/ })).toBeVisible();
  await expect(cast(page).getByRole("link", { name: /Furina/ })).toHaveCount(0);
});

test("a page left open over the reset moves to the new season", async ({
  page,
}) => {
  await openTheater(page);
  const season = page.getByRole("group", { name: "Season" });
  await expect(season.getByRole("button")).toHaveCount(2);

  await page.clock.fastForward(20 * 24 * 60 * 60 * 1000);
  await expect(season.getByRole("button")).toHaveCount(1);
  await expect(season.getByRole("button")).toContainText("Now");
});

test("coming back to the tab finds newly uploaded seasons", async ({
  page,
}) => {
  await openTheater(page);
  const season = page.getByRole("group", { name: "Season" });
  await expect(season.getByRole("button")).toHaveCount(2);
  const comeBack = () =>
    page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  let status = 200;
  await page.route("**/api/theater", (route) =>
    route.fulfill({ status, json: e2eTheaterSeasons(THEATER_NOW).slice(0, 1) }),
  );
  await comeBack();
  await expect(season.getByRole("button")).toHaveCount(1);

  // A refresh that fails leaves the page as it was.
  status = 502;
  const failed = page.waitForResponse("**/api/theater");
  await comeBack();
  await failed;
  await expect(season.getByRole("button")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("phones open an act's stages with a tap", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTheater(page, "/tools/theater?mode=lunar");
  const acts = page.getByRole("region", { name: "Acts", exact: true });

  // One possible stage: nothing to open.
  const boss = acts.getByRole("listitem").filter({ hasText: "Big Robot" });
  await expect(boss.first()).toBeVisible();
  await expect(boss.first()).toContainText("Lv. 89");
  await expect(boss.first()).toContainText("Elite");
  await expect(boss.getByRole("button")).toHaveCount(0);
  await expect(acts.getByRole("img", { name: "Pyro Slime" })).toBeHidden();
  await acts.getByRole("button", { name: "2 possible stages" }).click();
  await expect(acts.getByRole("img", { name: "Pyro Slime" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});

test("boss acts sit in act order with the others", async ({ page }) => {
  await openTheater(page, "/tools/theater?mode=lunar");
  const rows = page
    .getByRole("region", { name: "Acts", exact: true })
    .locator("ol > li");
  // "?" stands in for an enemy picture that didn't load.
  await expect(rows).toHaveText([
    /^1\s*Lv\. 84/,
    /^2\s*Lv\. 89\s*(\?\s*)?Big Robot/,
    /^3/,
  ]);
  await expect(page.getByRole("heading", { name: "Bosses" })).toHaveCount(0);
});

test("a failed load can be retried", async ({ page }) => {
  await installApiMocks(page);
  let fail = true;
  await page.route("**/api/theater", async (route) => {
    if (fail) await route.fulfill({ status: 502, body: "no" });
    else await route.fallback();
  });
  await page.goto("/tools/theater");
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible();
  fail = false;
  await retry.click();
  await expect(
    page.getByRole("heading", { name: "Acts", exact: true }),
  ).toBeVisible();
});
