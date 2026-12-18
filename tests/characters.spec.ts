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

/** One simulated team: 100K at its 2-cost baseline, 200K at 4 cost. */
const SIM_KEYS = ["Furina", "Yelan", "Zhongli", "Albedo"];
function simAt(cost: number, dps: number, kind: string) {
  return {
    state_key: `${kind}-${cost}`,
    label: kind,
    kind,
    cost,
    dps,
    characters: SIM_KEYS.map((key) => ({
      key,
      cons: 0,
      weapon: { key: "FavoniusSword", refinement: 1, level: 90 },
    })),
  };
}

async function mockFurina(page: Page) {
  await installApiMocks(page);
  await page.route("**/api/character-kit/**", (route) =>
    route.fulfill({
      json: {
        name_id: "Furina",
        name: "Furina",
        title: "Endless Solo of Solitude",
        element: "Hydro",
        is_traveler: false,
        assets: { namecard: "UI_NameCardPic_Furina_P" },
      },
    }),
  );
  await page.route("**/api/character-summary/**", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.route("**/api/investment", (route) =>
    route.fulfill({
      json: {
        teams: [
          {
            version: 1,
            team_key: "furina-team",
            team_name: "Furina team",
            baseline_cost: 2,
            characters: SIM_KEYS,
            results: [
              simAt(2, 100_000, "baseline"),
              simAt(4, 200_000, "vertical"),
            ],
          },
        ],
      },
    }),
  );
}

test("simulated teams rank by cost or at their baseline", async ({ page }) => {
  await mockFurina(page);
  await page.goto("/characters?c=Furina");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Teams & usage" }).click();
  await page.getByRole("button", { name: "Simulated" }).click();

  const team = page.getByRole("link", { name: /DPS$/ });
  await expect(team).toHaveAccessibleName(/200K DPS/);
  await expect(team).toHaveAttribute("href", "/teams/furina-team");
  // Nothing was simulated at 5, so it isn't offered.
  const cost = page.getByRole("group", { name: "Cost" });
  await expect(cost.getByRole("button")).toHaveText(["Baseline", "4"]);

  await cost.getByRole("button", { name: "Baseline" }).click();
  await expect(team).toHaveAccessibleName(/100K DPS/);
  await expect(team).toContainText("2 cost");
});

test("Escape in the character menu leaves the drawer open", async ({
  page,
}) => {
  await mockFurina(page);
  await page.goto("/characters?c=Furina");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Character actions" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  expect(openCharacter(page)).toBe("Furina");
});

test("a character's own page is server-rendered and saves edits", async ({
  page,
}) => {
  await mockFurina(page);
  const html = await (await page.request.get("/characters/Furina")).text();
  expect(html).toContain("Furina test title");

  await page.goto("/characters/Furina");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "You", exact: true }).click();
  const level = page.getByRole("textbox", { name: "Exact level" });
  await level.fill("77");
  await level.press("Enter");

  const save = page.getByRole("button", { name: "Save", exact: true });
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  await save.click();
  await expect(save).toHaveCount(0);

  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "You", exact: true }).click();
  await expect(level).toHaveValue("77");
});
