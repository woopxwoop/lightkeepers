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

for (const how of ["Escape", "backdrop"] as const) {
  test(`closing a character with ${how} leaves no dead Back press`, async ({
    page,
  }) => {
    await installApiMocks(page);
    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    await gotoCharacters(page);
    const cards = page.locator("a.card");

    for (let i = 0; i < 3; i++) {
      await cards.nth(i).click();
      await expect.poll(() => openCharacter(page)).not.toBeNull();
      if (how === "Escape") await page.keyboard.press("Escape");
      else await page.locator(".drawer-backdrop").dispatchEvent("click");
      await expect.poll(() => openCharacter(page)).toBeNull();
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/settings$/);
  });
}

test("closing a character keeps filters set while it was open", async ({
  page,
}) => {
  await gotoCharacters(page);
  await page.locator("a.card").first().click();
  await expect.poll(() => openCharacter(page)).not.toBeNull();
  const search = page
    .getByRole("searchbox")
    .or(page.getByPlaceholder(/search/i));
  await search.first().fill("ben");
  await expect(page).toHaveURL(/q=ben/);
  await search.first().blur();
  await page.locator(".drawer-backdrop").dispatchEvent("click");
  await expect.poll(() => openCharacter(page)).toBeNull();
  await expect(search.first()).toHaveValue("ben");
  await expect(page).toHaveURL(/q=ben/);
});

test("a first visit gets the roster tip, a saved roster doesn't", async ({
  page,
}) => {
  await gotoCharacters(page);
  await expect(page.getByRole("button", { name: /Edit roster/ })).toBeVisible();
  await expect(page.locator("#roster-tip")).toHaveCount(0);

  await page.addInitScript(() => {
    localStorage.removeItem("charactersOwned");
    localStorage.setItem("lk:roster:guest", "{}");
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("#roster-tip")).toBeVisible();
});

test("leaving with unsaved roster edits asks first", async ({ page }) => {
  await gotoCharacters(page);
  await page.getByRole("button", { name: /Edit roster/ }).click();
  await page.locator("button.card").first().click();
  const inventory = page.getByRole("link", { name: "Inventory" }).first();

  let asked = "";
  page.once("dialog", (dialog) => {
    asked = dialog.message();
    void dialog.dismiss();
  });
  await inventory.click();
  await expect.poll(() => asked).toContain("without saving");
  await expect(page.getByText("Save 1 change")).toBeVisible();
  await expect(page).toHaveURL(/\/characters/);

  page.once("dialog", (dialog) => void dialog.accept());
  await inventory.click();
  await expect(page).toHaveURL(/\/inventory/);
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
