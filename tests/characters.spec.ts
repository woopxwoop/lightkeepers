import { test, expect, type Page } from "@playwright/test";
import { installApiMocks } from "./helpers";

const openCharacter = (page: Page) => new URL(page.url()).searchParams.get("c");

async function gotoCharacters(page: Page) {
  await installApiMocks(page);
  await page.goto("/characters", { waitUntil: "domcontentloaded" });
  await expect(page.locator('[id^="card-"]').first()).toBeVisible();
  await page.waitForLoadState("networkidle");
}

test("arrow keys step through characters and Escape closes", async ({
  page,
}) => {
  await gotoCharacters(page);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => openCharacter(page)).not.toBeNull();
  const first = openCharacter(page);

  await page.keyboard.press("ArrowRight");
  await expect.poll(() => openCharacter(page)).not.toBe(first);

  await page.keyboard.press("Escape");
  await expect.poll(() => openCharacter(page)).toBeNull();
});

test("keys in a dialog leave the characters behind it alone", async ({
  page,
}) => {
  await gotoCharacters(page);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => openCharacter(page)).not.toBeNull();
  const open = openCharacter(page);

  const dialog = page.getByRole("dialog", { name: "Farming itinerary" });
  await page.getByRole("button", { name: "Farm today", exact: true }).click();
  await expect(dialog).toBeVisible();

  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(openCharacter(page)).toBe(open);
});

test("a modified arrow key is left to the browser", async ({ page }) => {
  await gotoCharacters(page);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => openCharacter(page)).not.toBeNull();
  const open = openCharacter(page);

  // Whether the page cancelled the key is what decides if Back still works.
  const cancelled = await page.evaluate(() => {
    const press = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(press);
    return press.defaultPrevented;
  });
  expect(cancelled).toBe(false);
  await page.waitForTimeout(200);
  expect(openCharacter(page)).toBe(open);
});
