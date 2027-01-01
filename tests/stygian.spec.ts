import { test, expect } from "@playwright/test";
import { e2eLiveStygian, e2eStaticPayload } from "../src/lib/e2e/fixtures";
import {
  STYGIAN_TEAM_TOP,
  STYGIAN_TEAM_MIDDLE,
  STYGIAN_TEAM_BOTTOM,
  expectOwnerShare,
  installApiMocks,
  startWithoutRoster,
  trackApiPaths,
} from "./helpers";

test.beforeEach(async ({ page }) => {
  await installApiMocks(page);
});

test("stygian page shows board", async ({ page }) => {
  await page.goto("/stygian");
  expect(new URL(page.url()).pathname).toBe("/tools/stygian");

  await expect(
    page.getByRole("heading", { name: "Stygian Onslaught" }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Best board")).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByText("No team available for this field"),
  ).not.toBeVisible();
});

for (const path of ["/tools/abyss", "/tools/stygian"]) {
  test(`${path} has its cycle line beside the title, or above it when narrow`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(path);
    const title = page.getByText("Best board");
    const summary = page.getByRole("link", { name: "Summary", exact: true });
    await expect(title).toBeVisible({ timeout: 15_000 });
    await expect(summary).toHaveCount(1);
    const boxes = async () => {
      const [t, s] = [await title.boundingBox(), await summary.boundingBox()];
      return { t: t!, s: s! };
    };
    const wide = await boxes();
    expect(wide.s.x).toBeGreaterThan(wide.t.x + wide.t.width);
    expect(wide.s.y).toBeLessThan(wide.t.y + wide.t.height);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const { t, s } = await boxes();
      expect(s.y + s.height).toBeLessThanOrEqual(t.y);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBe(0);
    }
  });
}

test("Stygian explains the choices inside the source menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/tools/stygian");
  await page.getByLabel("Stygian solution source").press("Enter");
  const balanced = page.getByRole("option", { name: /Balanced/ });
  await expect(balanced).toContainText(
    "Popular teams with low-investment Fearless clears.",
  );
  await expect(balanced).toBeInViewport({ ratio: 1 });
});

test("the Stygian links stay when the teams can't load", async ({ page }) => {
  await page.route("**/api/static", (route) => route.fulfill({ status: 500 }));
  await page.goto("/tools/stygian");
  await expect(page.getByText(/Could not load Stygian teams/)).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.getByRole("link", { name: "Summary", exact: true }),
  ).toBeVisible();
});

test("live bosses keep returning clears, offers and video links before usage arrives", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "displayPreferences",
      JSON.stringify({ stygianSolverMode: "hybrid" }),
    ),
  );
  const liveStygian = e2eLiveStygian(Date.now());
  await page.route("**/api/static", (route) =>
    route.fulfill({ json: { ...e2eStaticPayload(), liveStygian } }),
  );
  const rows = [STYGIAN_TEAM_MIDDLE, STYGIAN_TEAM_BOTTOM, STYGIAN_TEAM_TOP].map(
    (team, i) => ({
      team_key: team.team_key,
      members: team.members,
      members_names: team.members_names,
      usage_rate: null,
      field_1_rate: null,
      field_2_rate: null,
      field_3_rate: null,
      enemy_id: i === 1 ? 1009061 : 1012063,
      min_cost: 0,
      frontier: [{ c: 0, t: 80 + i }],
    }),
  );
  await page.route("**/api/stygian-cheap-clears", (route) => {
    const body = route.request().postDataJSON();
    expect(body.scheduleId).toBe(liveStygian.scheduleId);
    expect(body.stygianVersion).toBeUndefined();
    expect(body.enemyIds).toEqual([1014061, 1012063, 1009061]);
    return route.fulfill({ json: { rows } });
  });
  await page.route("**/api/stygian-clear-videos", (route) =>
    route.fulfill({
      json: {
        clears: [
          {
            ...rows[0],
            clear_key: "one",
            difficulty: "Fearless",
            video_url: "https://example.org/clear",
          },
        ],
      },
    }),
  );
  await page.goto("/tools/stygian");
  await expect(page.getByText("Live winter cycle")).toBeVisible();
  await expect(page.getByText(/^Started /)).toBeVisible();
  await expect(page.getByText("No clears yet")).toHaveCount(1);
  await expect(page.getByText("Chimeric Shellspinner")).toBeVisible();
  await expect(page.getByText("80s", { exact: true })).toBeVisible();
  await expect(page.getByText("81s", { exact: true })).toBeVisible();
  await expect(page.getByText(/% usage/)).toHaveCount(0);
  await expect(page.getByLabel("Stygian solution source")).toHaveCount(0);
  await page.getByText("1 video", { exact: true }).click();
  await expect(
    page.locator('a[href="https://example.org/clear"]'),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Other teams/ }).click();
  await page.getByRole("button", { name: "Use this team for Field 2" }).click();
  await expect(page.getByText("82s", { exact: true })).toBeVisible();
  await expect(page.getByText("81s", { exact: true })).toBeVisible();
  await expect(page.getByText("Your pick")).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("displayPreferences")!)
          .stygianSolverMode,
    ),
  ).toBe("hybrid");
  await page.route("**/api/static", (route) =>
    route.fulfill({ json: e2eStaticPayload() }),
  );
  await page.route("**/api/stygian-cheap-clears", (route) =>
    route.fulfill({ json: { rows: [] } }),
  );
  await page.reload();
  await expect(page.getByLabel("Stygian solution source")).toHaveText(
    "Balanced",
  );
});

test("video clears keep other fields when a measured boss has no clears", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "displayPreferences",
      JSON.stringify({ stygianSolverMode: "video-c0r0" }),
    ),
  );
  const payload = e2eStaticPayload();
  const { top, middle, bottom } = payload.stygianEnemies;
  await page.route("**/api/static", (route) =>
    route.fulfill({
      json: { ...payload, stygianClearedBosses: [middle!.id, bottom!.id] },
    }),
  );
  await page.route("**/api/stygian-cheap-clears", (route) => {
    expect(route.request().postDataJSON().enemyIds).toContain(top!.id);
    return route.fulfill({
      json: {
        rows: [
          {
            ...STYGIAN_TEAM_MIDDLE,
            enemy_id: middle!.id,
            min_cost: 0,
            frontier: [{ c: 0, t: 80 }],
          },
        ],
      },
    });
  });
  await page.goto("/tools/stygian");
  await expect(page.getByText("80s", { exact: true })).toBeVisible();
  await expect(page.getByText("No clears yet")).toHaveCount(1);
  await expect(page.getByText("No matching team available")).toHaveCount(1);
  await expect(page.getByLabel("Stygian solution source")).toBeVisible();
});

test("live bosses distinguish roster gaps from unavailable clears", async ({
  page,
}) => {
  const liveStygian = e2eLiveStygian(Date.now());
  await page.route("**/api/static", (route) =>
    route.fulfill({ json: { ...e2eStaticPayload(), liveStygian } }),
  );
  await page.route(
    "**/api/stygian-cheap-clears",
    (route) => route.fulfill({ status: 500 }),
    { times: 1 },
  );
  await page.goto("/tools/stygian");
  await expect(
    page.getByText("Could not load clears right now."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("No matching team available")).toHaveCount(2);
  await expect(page.getByText("No clears yet")).toHaveCount(1);
});

test("without a roster, every mode shows teams", async ({ page }) => {
  await startWithoutRoster(page);
  const { top, middle, bottom } = e2eStaticPayload().stygianEnemies;
  const rows = [
    { ...STYGIAN_TEAM_TOP, enemy_id: top!.id, t: 80 },
    { ...STYGIAN_TEAM_BOTTOM, enemy_id: middle!.id, t: 81 },
    { ...STYGIAN_TEAM_MIDDLE, enemy_id: bottom!.id, t: 82 },
  ].map(({ t, ...row }) => ({ ...row, min_cost: 0, frontier: [{ c: 0, t }] }));
  await page.route("**/api/stygian-cheap-clears", (route) => {
    expect(route.request().postDataJSON().characters).toContain("Neuvillette");
    return route.fulfill({ json: { rows } });
  });
  await page.route("**/api/stygian-clear-videos", (route) =>
    route.fulfill({
      json: {
        clears: rows.map(({ team_key, enemy_id }) => ({
          clear_key: team_key,
          team_key,
          enemy_id,
          difficulty: "Fearless",
          cost: 0,
          time_s: 80,
          video_url: "https://example.org/clear",
        })),
      },
    }),
  );
  const teamRequests = trackApiPaths(page, ["/api/teams"]);
  await page.goto("/tools/stygian");

  const share = page.getByRole("button", { name: /^\d+% usage$/ });
  const mode = page.getByLabel("Stygian solution source");
  await expect(page.getByText("Most used teams", { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expectOwnerShare(page, 3, "40%");
  await expect(page.getByText("Best board")).toHaveCount(0);

  await mode.press("Enter");
  await page.getByRole("option", { name: /Balanced/ }).click();
  await expect(page.getByText("Popular teams", { exact: true })).toBeVisible();
  await expect(share).toHaveCount(3);

  await mode.press("Enter");
  await page.getByRole("option", { name: /Video clears/ }).click();
  await expect(page.getByText("Fastest clears", { exact: true })).toBeVisible();
  await expect(page.getByText("80s", { exact: true })).toBeVisible();
  await expect(share).toHaveCount(3);
  const videos = page.getByText("1 video", { exact: true }).first();
  const usage = share.first();
  for (const width of [1024, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const [v, u] = [
      (await videos.boundingBox())!,
      (await usage.boundingBox())!,
    ];
    // Side by side, or on the next line: never on top of each other.
    expect(v.x + v.width <= u.x || v.y + v.height <= u.y).toBe(true);
  }
  expect(teamRequests).toEqual([]);

  await page.getByRole("link", { name: "Find my teams" }).click();
  await expect(page).toHaveURL(/\/characters$/);
  await expect(page.getByText("or import from GOOD")).toBeVisible();
});

test("without a roster or usage data, live bosses show clears", async ({
  page,
}) => {
  await startWithoutRoster(page);
  const liveStygian = e2eLiveStygian(Date.now());
  await page.route("**/api/static", (route) =>
    route.fulfill({ json: { ...e2eStaticPayload(), liveStygian } }),
  );
  await page.route("**/api/stygian-cheap-clears", (route) =>
    route.fulfill({
      json: {
        rows: [
          {
            ...STYGIAN_TEAM_MIDDLE,
            usage_rate: null,
            enemy_id: liveStygian.enemies.middle.id,
            min_cost: 0,
            frontier: [{ c: 0, t: 80 }],
          },
        ],
      },
    }),
  );
  await page.goto("/tools/stygian");
  await expect(page.getByText("80s", { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText("Chimeric Shellspinner")).toBeVisible();
  await expect(page.getByRole("link", { name: "Find my teams" })).toBeVisible();
  await expect(page.getByText(/of players who have this team/)).toHaveCount(0);
});

test("without a roster or any teams, Stygian asks for a roster", async ({
  page,
}) => {
  await startWithoutRoster(page);
  await page.route("**/api/static", (route) =>
    route.fulfill({ json: { ...e2eStaticPayload(), allTeamsStygian: [] } }),
  );
  await page.goto("/tools/stygian");
  await expect(page.getByText(/^Set up your roster/)).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.getByRole("link", { name: "Configure roster" }),
  ).toBeVisible();
});

test("without a roster, a tap explains the usage", async ({ browser }) => {
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 320, height: 800 },
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  await installApiMocks(page);
  await startWithoutRoster(page);
  await page.goto("/tools/stygian");
  await page.getByRole("button", { name: "40% usage" }).tap();
  const details = page.getByRole("dialog", { name: "Usage" });
  await expect(details).toContainText(
    "Used by 40% of players who have this team",
  );
  await page.keyboard.press("Escape");
  await expect(details).toHaveCount(0);
  await context.close();
});
