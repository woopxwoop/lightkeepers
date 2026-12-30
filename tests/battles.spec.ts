import { test, expect, type Page } from "@playwright/test";
import type { Battles } from "../src/lib/boards/battle-summary";
import {
  abyssWins,
  attachBattles,
  battleWin,
  COMPLETE,
  PARTIAL,
} from "./battle-data";
import { installApiMocks, PRODUCTION_BUILD, wrongText } from "./helpers";

test.skip(PRODUCTION_BUILD, "dev only");

const NOW = new Date("2026-12-30T12:00:00Z");
const NOTHING: Battles = { wins: [], reads: [] };

async function open(
  page: Page,
  battles: Battles,
  path = "/history/battles",
  options?: Parameters<typeof attachBattles>[2],
) {
  await page.clock.install({ time: NOW });
  await installApiMocks(page);
  await attachBattles(page, battles, options);
  await page.goto(path);
}

const card = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

async function noSideScroll(page: Page) {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  );
  expect(extra).toBeLessThanOrEqual(0);
}

/** Text that runs into other text or past its card. */
const collisions = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("section.card")].flatMap(
      (el) => {
        const edge = el.getBoundingClientRect();
        const [result, arcana] = [".result", ".arcana"].map((s) =>
          el.querySelector(s)?.getBoundingClientRect(),
        );
        const last = arcana ?? result;
        return [
          last && last.right > edge.right ? "past the card" : "",
          result && arcana && result.right > arcana.left ? "overlap" : "",
        ].filter(Boolean);
      },
    ),
  );

for (const width of [1920, 1280, 1024, 900, 768, 390, 320]) {
  test(`the newest season of each mode fits at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, COMPLETE);
    await expect(card(page, "Stygian")).toContainText("296s");
    await expect(card(page, "Stygian")).toContainText("v7.3 · Dire");
    await expect(card(page, "Abyss")).toContainText("9 / 9 stars");
    await expect(card(page, "Abyss")).toContainText("December 2026 · Floor 12");
    await expect(card(page, "Theater")).toContainText("10 / 10 acts");
    await expect(card(page, "Theater")).toContainText("2 / 2 Arcana");
    await expect(card(page, "Theater")).toContainText("December 2026 · Lunar");
    await expect(card(page, "Theater")).toContainText("Ends Jan 1");
    await expect(page.getByText("may be missing")).toHaveCount(0);
    await noSideScroll(page);
    expect(await collisions(page)).toEqual([]);
  });
}

test("partly saved seasons get a plus and no made-up time", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, PARTIAL);
  await expect(card(page, "Stygian")).toContainText("No time yet");
  await expect(card(page, "Abyss")).toContainText("6+ / 9");
  await expect(card(page, "Theater")).toContainText("7+ / 10 acts");
  await expect(card(page, "Theater")).toContainText("1+ / 2 Arcana");
  await expect(page.getByText("Some wins may be missing")).toHaveCount(2);
  expect(await collisions(page)).toEqual([]);
  expect((await wrongText(page)).wrong).toEqual([]);
});

test("a mode with nothing saved says so beside one that has", async ({
  page,
}) => {
  await open(page, { ...NOTHING, wins: abyssWins("126", [433, 434, 435]) });
  await expect(card(page, "Abyss")).toContainText("9 / 9");
  await expect(card(page, "Stygian")).toContainText("Nothing yet");
  await expect(card(page, "Theater")).toContainText("Nothing yet");
});

test("nothing saved points to the desktop app", async ({ page }) => {
  await open(page, NOTHING);
  await expect(page.getByText("See how you did each season.")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Get the desktop app" }),
  ).toHaveAttribute("href", "/app");
  await expect(page.getByText("Nothing yet")).toHaveCount(0);
});

test("signed out asks to sign in", async ({ page }) => {
  await open(page, NOTHING, undefined, { user: null });
  await expect(page.getByText("Sign in to see your battles.")).toBeVisible();
});

test("a failed load can be tried again", async ({ page }) => {
  let status = 500;
  await open(page, COMPLETE, undefined, { status: () => status });
  await expect(page.getByText("Could not load your battles.")).toBeVisible();
  status = 200;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(card(page, "Stygian")).toContainText("296s");
});

test("another server's battles are kept apart", async ({ page }) => {
  await open(page, {
    ...COMPLETE,
    wins: [...COMPLETE.wins, battleWin({ server: "os_asia" })],
  });
  await expect(card(page, "Abyss")).toContainText("9 / 9");
  await page.getByRole("button", { name: "Game server" }).click();
  await page.getByRole("option", { name: "Asia" }).click();
  await expect(page).toHaveURL(/server=os_asia/);
  await expect(card(page, "Abyss")).toContainText("3+ / 9");
  await expect(card(page, "Stygian")).toContainText("Nothing yet");
});

test("Pulls and Battles are tabs of History", async ({ page }) => {
  await open(page, COMPLETE, "/history/pulls");
  const kinds = page.getByRole("navigation", { name: "Kind of history" });
  await expect(kinds.locator("[aria-current]")).toHaveText("Pulls");
  await kinds.getByRole("link", { name: "Battles" }).click();
  await expect(page).toHaveURL(/\/history\/battles$/);
  await expect(kinds.locator("[aria-current]")).toHaveText("Battles");
  await expect(
    page
      .getByRole("navigation", { name: "Account pages" })
      .locator("[aria-current]"),
  ).toHaveText("History");
});
