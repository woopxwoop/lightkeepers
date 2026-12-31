import { expect, test, type Page } from "@playwright/test";
import { attachBattles, COMPLETE } from "./battle-data";
import { installApiMocks, PRODUCTION_BUILD } from "./helpers";

// Pull history isn't public yet: a production build must not serve it, name it
// or link to it.
test.skip(!PRODUCTION_BUILD, "production only");

async function signIn(page: Page): Promise<void> {
  await installApiMocks(page);
  await attachBattles(page, COMPLETE);
  await page.route("**/api/achievements", (route) =>
    route.fulfill({ json: { achievements: null } }),
  );
}

test("the pull history page is a 404", async ({ page }) => {
  await signIn(page);
  expect((await page.goto("/history/pulls"))?.status()).toBe(404);
  await expect(page.getByText("Import a file")).toHaveCount(0);
});

test("/history skips it", async ({ request }) => {
  const res = await request.get("/history", { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(new URL(res.headers().location, res.url()).pathname).toBe(
    "/history/battles",
  );
});

test("the nav leaves it out on desktop and phone", async ({ page }) => {
  await signIn(page);
  await page.goto("/inventory");
  await expect(
    page.getByRole("navigation", { name: "Account pages" }).getByRole("link"),
  ).toHaveText(["Characters", "Inventory", "Battles", "Achievements"]);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(
    page.getByRole("dialog", { name: "Navigation menu" }),
  ).not.toContainText(/history/i);
});

for (const path of [
  "/",
  "/app",
  "/achievements",
  "/history/battles",
  "/history/battles/stygian",
  "/characters",
  "/inventory",
  "/tools/pulls",
  "/settings",
]) {
  test(`${path} doesn't mention or link to it`, async ({ page }) => {
    await signIn(page);
    await page.goto(path);
    // Signed-in content is up, not only what the server rendered.
    await page.getByRole("button", { name: "Profile and settings" }).click();
    await expect(
      page.getByRole("button", { name: "Sign out" }),
    ).not.toHaveCount(0);
    await page.waitForLoadState("networkidle");

    await expect(page.locator('a[href*="history/pulls"]')).toHaveCount(0);
    await expect(page.locator('a[href$="/history"]')).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Kind of history" }),
    ).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(
      /pull history|wish history|import your pulls/i,
    );
  });
}

test("settings has no sync key or Battle Chronicle import", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/settings");
  await expect(page.getByText("test@example.com")).toBeVisible();
  await expect(page.getByText("Sync key")).toHaveCount(0);
  await expect(page.getByText("Battle Chronicle")).toHaveCount(0);
});
