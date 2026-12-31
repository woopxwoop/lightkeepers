import { expect, test } from "@playwright/test";
import { installApiMocks, PRODUCTION_BUILD } from "./helpers";

test("a production build hides dev-only pages and key creation", async ({
  page,
}) => {
  test.skip(!PRODUCTION_BUILD, "production only");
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

  expect((await page.goto("/achievements"))?.status()).toBe(404);
  expect((await page.goto("/app"))?.status()).toBe(404);
  expect((await page.goto("/history"))?.status()).toBe(404);
  expect((await page.goto("/history/pulls"))?.status()).toBe(404);
  for (const path of ["", "/stygian", "/abyss", "/theater"])
    expect((await page.goto(`/history/battles${path}`))?.status()).toBe(404);
  expect((await page.request.get("/app/download")).status()).toBe(404);

  await page.goto("/inventory");
  await expect(
    page.getByRole("navigation", { name: "Account pages" }).getByRole("link"),
  ).toHaveText(["Characters", "Inventory"]);

  await page.goto("/settings");
  await expect(page.getByText("test@example.com")).toBeVisible();
  await expect(page.getByText("Sync key")).toHaveCount(0);
  await expect(page.getByText("Battle Chronicle")).toHaveCount(0);
});
