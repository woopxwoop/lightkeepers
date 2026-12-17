import { test, expect } from "@playwright/test";
import {
  ABYSS_TEAM_BOTTOM,
  ABYSS_TEAM_TOP,
  emptyAbyssEnemies,
  installApiMocks,
} from "./helpers";
import { attachBrowserDebug } from "./debug";

const CLIENT_API_TIMEOUT = 45_000;

test.beforeEach(async ({ page }) => {
  attachBrowserDebug(page);
  await installApiMocks(page);
});

test("abyss solver fills both slots", async ({ page }) => {
  await page.goto("/tools/abyss");

  await expect(page.getByText("Best board")).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByText("No team available for this side"),
  ).not.toBeVisible();
});

test("abyss enemies toggle works", async ({ page }) => {
  const teamsRes = page.waitForResponse(
    (res) => new URL(res.url()).pathname.endsWith("/api/teams"),
    { timeout: CLIENT_API_TIMEOUT },
  );

  await page.goto("/tools/abyss");
  await expect(page.getByText("Best board")).toBeVisible({ timeout: 15_000 });
  await teamsRes;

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
