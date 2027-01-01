import { test, expect, type Page } from "@playwright/test";
import {
  ABYSS_TEAM_BOTTOM,
  ABYSS_TEAM_TOP,
  emptyAbyssEnemies,
  installApiMocks,
  trackApiPaths,
} from "./helpers";
import { attachBrowserDebug } from "./debug";

const CLIENT_API_TIMEOUT = 45_000;

test.beforeEach(async ({ page }) => {
  attachBrowserDebug(page);
  await installApiMocks(page);
});

/** Works whether this or the helper's roster seed runs first. */
async function startWithoutRoster(page: Page) {
  await page.addInitScript(() => {
    localStorage.removeItem("charactersOwned");
    localStorage.setItem("lk:roster:guest", "{}");
  });
}

/** A new Abyss that has no usage data yet. */
async function mockForecast(page: Page) {
  await page.route("**/api/static", async (route) => {
    await route.fulfill({
      json: {
        latestAbyssVersion: { version_number: 1 },
        latestStygianVersion: { version_number: 1 },
        allTeamsAbyss: [],
        allTeamsStygian: [],
        abyssForecast: {
          afterVersion: 1,
          closeTime: "2099-01-01T00:00:00Z",
          enemies: {
            ...emptyAbyssEnemies,
            buffName: "Test Moon",
            openTime: "2026-01-01T00:00:00Z",
          },
          teams: [ABYSS_TEAM_TOP, ABYSS_TEAM_BOTTOM],
        },
      },
    });
  });
}

test("Abyss fills both slots and toggles enemies", async ({ page }) => {
  const teamsRes = page.waitForResponse(
    (res) => new URL(res.url()).pathname.endsWith("/api/teams"),
    { timeout: CLIENT_API_TIMEOUT },
  );

  await page.goto("/tools/abyss");
  await expect(page.getByText("Best board")).toBeVisible({ timeout: 15_000 });
  await teamsRes;
  await expect(
    page.getByText("No team available for this side"),
  ).not.toBeVisible();

  const toggle = page.getByRole("button", { name: /enemies/i });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
});

test("a new Abyss without data shows predicted teams, not usage", async ({
  page,
}) => {
  await mockForecast(page);
  // The forecast must not depend on the measured-team request.
  await page.route("**/api/teams", (route) => route.fulfill({ status: 500 }));
  await page.goto("/tools/abyss");

  await expect(page.getByText("Predicted board")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("note")).toContainText("No usage data yet");
  await expect(page.getByText("Test Moon")).toBeVisible();
  await expect(page.getByRole("img", { name: "Hu Tao" }).first()).toBeVisible();
  await expect(page.getByText(/usage in\s+this half/)).toHaveCount(0);
});

test("without a roster, the most used teams show first", async ({ page }) => {
  await startWithoutRoster(page);
  const teamRequests = trackApiPaths(page, ["/api/teams"]);
  await page.goto("/tools/abyss");

  await expect(page.getByText("Most used teams")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("img", { name: "Hu Tao" }).first()).toBeVisible();
  await expect(
    page.getByText(/^Used by \d+% of players who have this team$/),
  ).toHaveCount(2);
  await expect(page.getByText(/usage in\s+this half/)).toHaveCount(0);
  // A roster holder's heading and controls stay out of it.
  await expect(page.getByText("Best board")).toHaveCount(0);
  expect(teamRequests).toEqual([]);

  await page.getByRole("link", { name: "Find my teams" }).click();
  await expect(page).toHaveURL(/\/characters$/);
  await expect(page.getByText("or import from GOOD")).toBeVisible();
});

test("without a roster and without data, teams are predicted", async ({
  page,
}) => {
  await startWithoutRoster(page);
  await mockForecast(page);
  await page.goto("/tools/abyss");

  await expect(page.getByText("Predicted board")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("link", { name: "Find my teams" })).toBeVisible();
  await expect(page.getByText(/of players who have this team/)).toHaveCount(0);
});
