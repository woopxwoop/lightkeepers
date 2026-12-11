import { test, expect, type Page, type Route } from "@playwright/test";
import { installApiMocks } from "./helpers";
import { attachBrowserDebug } from "./debug";

// Layout sheets mount through LoadOnFirstOpen: the chunk is imported on the
// first open request, and a failed import resets the open store for a retry.

async function gotoHydratedHome(page: Page): Promise<void> {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
}

function farmButton(page: Page) {
  return page.getByRole("button", { name: "Farm today", exact: true });
}

function farmDialog(page: Page) {
  return page.getByRole("dialog", { name: "Farming itinerary" });
}

test("farming button opens the farming sheet", async ({ page }) => {
  attachBrowserDebug(page);
  await installApiMocks(page);
  await gotoHydratedHome(page);

  await farmButton(page).click();

  await expect(farmDialog(page)).toBeVisible();
  await expect(farmButton(page)).toHaveAttribute("aria-expanded", "true");
});

test("farming sheet retries after its chunk fails to load", async ({
  page,
}) => {
  attachBrowserDebug(page);
  await installApiMocks(page);
  await gotoHydratedHome(page);

  // Dev serves `/src/…/*.svelte?…`, the build serves hashed `/_app/…/*.js`;
  // once hydrated and idle, every script request is a lazy chunk.
  let blocked = true;
  const abortWhileBlocked = async (route: Route) => {
    if (blocked) await route.abort("failed");
    else await route.fallback();
  };
  await page.route("**/*.js*", abortWhileBlocked);
  await page.route("**/*.svelte*", abortWhileBlocked);

  let navigations = 0;
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations += 1;
  });

  const chunkFailed = page.waitForEvent("requestfailed");
  await farmButton(page).click();
  await chunkFailed;

  await expect
    .poll(() => farmButton(page).getAttribute("aria-expanded"))
    .toBe("false");
  await expect(farmDialog(page)).toHaveCount(0);
  expect(navigations).toBe(0);

  blocked = false;
  await farmButton(page).click();

  await expect(farmDialog(page)).toBeVisible();
  await expect(farmButton(page)).toHaveAttribute("aria-expanded", "true");
});
