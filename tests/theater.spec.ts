import { test, expect, type Page } from "@playwright/test";
import { installApiMocks } from "./helpers";

// Imaginarium Theater: cast, difficulty and season switches, acts on phones.

// The middle of the month: near its end, the game server may already be in the next.
test.beforeEach(async ({ page }) => {
  const now = new Date();
  await page.clock.setFixedTime(
    new Date(now.getFullYear(), now.getMonth(), 15, 12),
  );
});

/** A saved guest roster: one ready Hydro, one Pyro to level, one Anemo. */
async function openTheater(page: Page, path = "/tools/theater") {
  await installApiMocks(page);
  await page.addInitScript(() => {
    const progress = (level: number) => ({
      level,
      ascension: 4,
      constellation: 0,
      talents: { normal: 1, skill: 1, burst: 1 },
      weapon: null,
    });
    const owned: Record<string, number> = { Furina: 90, Hutao: 60, Kazuha: 80 };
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
        ].map((name_id) => ({
          name_id,
          isOwned: name_id in owned,
          progress: owned[name_id] ? progress(owned[name_id]) : null,
        })),
      ),
    );
  });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Other acts" })).toBeVisible();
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
  await expect(cast(page)).toContainText("Ready");

  await difficulty(page, "Lunar").click();
  await expect(page).toHaveURL(/mode=lunar/);
  // One trial, Furina and a borrowed character, of five.
  await expect(cast(page)).toContainText("3 / 5");
  await expect(cast(page)).toContainText("2 more to enter");
  await expect(cast(page)).toContainText("60 → 70");
  // Two more could join, but the roster has no level for them.
  await expect(cast(page)).toContainText("2 without a level");
  await cast(page).getByRole("button", { name: "See cast" }).click();
  await expect(cast(page).getByRole("link", { name: /Furina/ })).toBeVisible();
  await expect(cast(page).getByRole("link", { name: /Kazuha/ })).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Arcana Challenges" }),
  ).toContainText("Geo bursts");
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

test("a tab left open over the reset shows the new season", async ({
  page,
}) => {
  await openTheater(page);
  await expect(page.getByText(/days left$/)).toBeVisible();
  const season = page.getByRole("group", { name: "Season" });
  await expect(season.getByRole("button")).toHaveCount(2);

  const now = new Date();
  await page.clock.setFixedTime(
    new Date(now.getFullYear(), now.getMonth() + 1, 15, 12),
  );
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(season.getByRole("button")).toHaveCount(1);
  await expect(season.getByRole("button")).toContainText("Now");
});

test("phones open an act's stages with a tap", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTheater(page, "/tools/theater?mode=lunar");
  const acts = page.getByRole("region", { name: "Other acts" });

  await expect(page.getByText("Big Robot")).toBeVisible();
  await expect(acts.getByRole("img", { name: "Pyro Slime" })).toBeHidden();
  await acts.getByRole("button", { name: "2 possible stages" }).click();
  await expect(acts.getByRole("img", { name: "Pyro Slime" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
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
  await expect(page.getByRole("heading", { name: "Other acts" })).toBeVisible();
});
