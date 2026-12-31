import { test, expect, type Page } from "@playwright/test";
import type { Battles } from "../src/lib/boards/battle-summary";
import {
  abyssWins,
  attachBattles,
  battleWin,
  COMPLETE,
  LONG,
  PARTIAL,
} from "./battle-data";
import { installApiMocks, PRODUCTION_BUILD, wrongText } from "./helpers";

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
  await expect(card(page, "Stygian")).toContainText("No total time yet");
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
  await expect(page.getByText("saves your wins as you play")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Get the desktop app" }),
  ).toHaveAttribute("href", "/app");
  await expect(page.getByText("Nothing yet")).toHaveCount(0);
});

test("signed out asks to sign in", async ({ page }) => {
  await open(page, NOTHING, undefined, { user: null });
  await expect(page.getByText("Sign in to see your battles.")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Lightkeepers Desktop App" }),
  ).toHaveAttribute("href", "/app");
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
  test.skip(PRODUCTION_BUILD, "pull history is dev only");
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

const season = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

/** Anything in a season's row that runs past the row or over a neighbor. */
const spills = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".seasons > section")].flatMap(
      (row) => {
        const edge = row.getBoundingClientRect();
        const out = [...row.querySelectorAll("p, h2, h3, button, .team")]
          .map((el) => ({ el, box: el.getBoundingClientRect() }))
          .filter(({ box }) => box.right > edge.right + 0.5);
        const over = [
          ...row.querySelectorAll(".top, .half, .act, .summary"),
        ].flatMap((line) => {
          const boxes = [...line.children]
            .map((el) => el.getBoundingClientRect())
            .filter((box) => box.width);
          return boxes.filter((a, i) =>
            boxes
              .slice(i + 1)
              .some(
                (b) =>
                  a.right > b.left + 0.5 &&
                  b.right > a.left + 0.5 &&
                  a.bottom > b.top + 0.5 &&
                  b.bottom > a.top + 0.5,
              ),
          );
        });
        return [
          ...out.map(({ el }) => el.className),
          ...over.map(() => "over"),
        ];
      },
    ),
  );

for (const width of [1920, 1280, 1024, 768, 390, 320]) {
  test(`every season of each mode fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, LONG, "/history/battles/stygian");
    const rows = page.locator(".seasons > section");
    const modes = page.getByRole("navigation", { name: "Mode" });

    await expect(rows).toHaveCount(14);
    await expect(rows.first()).toContainText("v7.3");
    await expect(rows.last()).toContainText("v5.7");
    await expect(season(page, "v7.3")).toContainText("Glacial Wolf");
    await expect(page.getByText("No solo win")).toHaveCount(1);
    await season(page, "v7.3")
      .getByRole("button", { name: "+3 teams" })
      .click();
    await expect(season(page, "v7.3")).toContainText("131s");
    await expect(season(page, "v7.3")).toContainText("Fearless");
    expect(await spills(page)).toEqual([]);
    await noSideScroll(page);

    await modes.getByRole("link", { name: "Abyss" }).click();
    await expect(rows).toHaveCount(2);
    await expect(season(page, "Jan 2027")).toContainText("6+");
    await expect(page.getByText("No 3★ win saved")).toHaveCount(1);
    await season(page, "Dec 2026")
      .getByRole("button", { name: "Floor 11" })
      .click();
    await expect(season(page, "Dec 2026")).toContainText("11-3");
    expect(await spills(page)).toEqual([]);
    await noSideScroll(page);

    await modes.getByRole("link", { name: "Theater" }).click();
    await expect(rows).toHaveCount(24);
    const newest = season(page, "Jan 2027");
    await expect(newest).toContainText("2 / 2 Arcana");
    await newest.getByRole("button", { name: "All acts" }).click();
    await expect(newest).toContainText("Act 9");
    await expect(newest).toContainText("Visionary");
    expect(await spills(page)).toEqual([]);
    await noSideScroll(page);
  });
}

for (const mode of ["stygian", "abyss", "theater"]) {
  test(`${mode} history copes with little or nothing saved`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await open(page, PARTIAL, `/history/battles/${mode}`);
    const row = page.locator(".seasons > section");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(
      { stygian: "No total time yet", abyss: "6+", theater: "7+" }[mode]!,
    );
    const more = row.getByRole("button");
    if (await more.count()) await more.click();
    expect(await spills(page)).toEqual([]);
    expect((await wrongText(page)).wrong).toEqual([]);

    await page.route("**/api/battles", (route) =>
      route.fulfill({ json: { account: "u1", ...NOTHING } }),
    );
    await page.reload();
    await expect(page.getByText(/seasons saved yet/)).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Get the desktop app" }),
    ).toBeVisible();
  });
}

test("a mode's page opens from its card and keeps the server", async ({
  page,
}) => {
  await open(
    page,
    { ...COMPLETE, wins: [...COMPLETE.wins, battleWin({ server: "os_asia" })] },
    "/history/battles?server=os_asia",
  );
  await card(page, "Abyss").getByRole("link", { name: "All seasons" }).click();
  await expect(page).toHaveURL(/\/history\/battles\/abyss\?server=os_asia$/);
  await expect(page.locator("h1")).toHaveText("Abyss history");
  await expect(season(page, "Dec 2026")).toContainText("3+");
  await page.getByRole("link", { name: "‹ Battles" }).first().click();
  await expect(page).toHaveURL(/\/history\/battles\?server=os_asia$/);
});

test("teams that differ only in the Traveler's element look different", async ({
  page,
}) => {
  const teams = ["Pyro", "Dendro"].map((travelerElement) =>
    battleWin({
      mode: "stygian",
      scheduleId: "5269014",
      difficulty: 6,
      stage: 1,
      part: 0,
      team: [2, 3, 7, 10000005],
      travelerElement,
      result: null,
    }),
  );
  await open(page, { ...NOTHING, wins: teams }, "/history/battles/stygian");
  await page.getByRole("button", { name: "+1 team" }).click();
  await expect(page.getByRole("img", { name: "Pyro" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Dendro" })).toBeVisible();
});

for (const user of [null, "u1"])
  test(`an empty header leaves no gap, ${user ? "signed in" : "signed out"}`, async ({
    page,
  }) => {
    // Dev builds always show the pull history tabs there.
    test.skip(!PRODUCTION_BUILD, "production only");
    await open(page, user ? COMPLETE : NOTHING, "/history/battles", { user });
    await expect(
      user
        ? page.getByRole("region", { name: "Abyss", exact: true })
        : page.getByText("Sign in to see your battles."),
    ).toBeVisible();
    // Not toBeHidden(): that also passes for an empty box that adds a gap.
    await expect(page.locator(".head")).toHaveCSS("display", "none");
  });

test("an unknown mode is a 404", async ({ page }) => {
  await installApiMocks(page);
  expect((await page.goto("/history/battles/domains"))?.status()).toBe(404);
});
