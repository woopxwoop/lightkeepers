import { test, expect, type Page } from "@playwright/test";
import catalog from "../src/lib/data/achievements.json" with { type: "json" };
import { installApiMocks } from "./helpers";

/** Two of three tiers done, and halfway through the third. */
const series = catalog.achievements.find((a) => a.tiers.length === 3)!;
const [first, second, third] = series.tiers;
const category = catalog.categories.find((c) => c.id === series.category)!;

const ACHIEVEMENTS = {
  finished: [
    { id: first.id, finishedAt: 1_700_000_000 },
    { id: second.id, finishedAt: 1_760_000_000 },
  ],
  inProgress: [
    {
      id: third.id,
      progress: Math.ceil(third.total / 2),
      total: third.total,
    },
  ],
};

async function openSignedIn(page: Page, achievements: unknown, path = "") {
  await installApiMocks(page);
  await page.route("**/api/auth/get-session*", (route) =>
    route.fulfill({
      json: {
        user: { id: "u1", name: "Test User", email: "test@example.com" },
        session: { id: "s1", userId: "u1" },
      },
    }),
  );
  await page.route("**/api/calculator-goals", (route) =>
    route.fulfill({ json: { account: "u1", rev: null, goals: null } }),
  );
  await page.route("**/api/achievements", (route) =>
    route.fulfill({ json: { achievements } }),
  );
  await page.goto(`/achievements${path}`);
}

const rows = (page: Page) =>
  page.getByRole("list", { name: /^(To do|Done)$/ }).getByRole("listitem");

test("shows the next tier first, and the finished one under Done", async ({
  page,
}) => {
  await openSignedIn(page, ACHIEVEMENTS);
  await expect(page.getByRole("region", { name: "Total" })).toContainText(
    "2 / 1,924",
  );
  await expect(rows(page).first()).toContainText(series.name);
  await expect(rows(page).first()).toContainText(third.description);
  await expect(rows(page).first().getByLabel("2 of 3 done")).toBeVisible();

  await page.getByRole("button", { name: /^Done/ }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText(second.description);
  await expect(rows(page)).toContainText("2025");
  await expect(page).toHaveURL(/show=done/);
});

test("categories and search narrow the list", async ({ page }) => {
  await openSignedIn(page, ACHIEVEMENTS);
  await page
    .getByRole("group", { name: "Categories" })
    .getByRole("button", { name: category.name })
    .click();
  await expect(page).toHaveURL(new RegExp(`category=${category.id}`));

  await page.getByLabel("Search achievements").fill(series.name);
  await expect(rows(page).first()).toContainText(series.name);
  await page.getByLabel("Search achievements").fill("zzzz");
  await expect(page.getByText("No matches.")).toBeVisible();
});

test("a phone picks the category from a menu", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await openSignedIn(page, ACHIEVEMENTS);
  await page.getByRole("button", { name: "Category" }).click();
  await page.getByRole("option", { name: category.name }).first().click();
  await expect(page).toHaveURL(new RegExp(`category=${category.id}`));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("a failed refresh keeps the list and offers a retry", async ({ page }) => {
  await openSignedIn(page, ACHIEVEMENTS);
  await expect(rows(page).first()).toBeVisible();
  await page.route("**/api/achievements", (route) =>
    route.fulfill({ status: 500 }),
  );
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(page.getByText("Could not refresh achievements.")).toBeVisible();
  await expect(rows(page).first()).toBeVisible();

  await page.unroute("**/api/achievements");
  await page.route("**/api/achievements", (route) =>
    route.fulfill({ json: { achievements: ACHIEVEMENTS } }),
  );
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Could not refresh achievements.")).toBeHidden();
});

test("points to the desktop app when there are none, signed in or out", async ({
  page,
}) => {
  await openSignedIn(page, null);
  await expect(page.getByText("No achievements saved yet.")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Get the desktop app" }),
  ).toHaveAttribute("href", "/app");

  await page.unroute("**/api/auth/get-session*");
  await page.route("**/api/auth/get-session*", (route) =>
    route.fulfill({ json: null }),
  );
  await page.reload();
  await expect(
    page.getByText("Sign in to see your achievements."),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Lightkeepers Desktop App" }),
  ).toHaveAttribute("href", "/app");
});
