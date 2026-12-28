import { test, expect, type Page } from "@playwright/test";
import { installApiMocks } from "./helpers";

const config = (level: number, ascension: number, talent: number) => ({
  level,
  ascension,
  talents: { normal: talent, skill: talent, burst: talent },
});
const goal = (id: string, name_id: string, start: object) => ({
  id,
  kind: "character",
  name_id,
  start,
  target: config(90, 6, 8),
});

const track = { proudSkillGroupId: 1, levels: [] };

async function gotoPlanner(page: Page) {
  await installApiMocks(page);
  await page.route("**/api/upgrade-costs*", (route) =>
    route.fulfill({
      json: {
        characters: ["Yae", "Bennett"].map((name_id) => ({
          name_id,
          name: name_id,
          element: "Electro",
          promotes: [],
          talents: { normal: track, skill: track, burst: track },
        })),
        weapons: [],
        materials: {},
        curves: {
          avatarLevelExp: Array(91).fill(1000),
          weaponLevelExpByRarity: {},
          avatarExpItems: [],
          weaponExpItems: [],
        },
      },
    }),
  );
  const goals = [
    goal("done", "Yae", config(90, 6, 8)),
    goal("open", "Bennett", config(80, 6, 8)),
  ];
  await page.addInitScript((goals) => {
    if (localStorage.getItem("lk:goals:guest")) return;
    const data = { version: 1, goals, selectedId: "open" };
    const slot = { v: 1, data, dirty: false, server: { state: "unseen" } };
    localStorage.setItem("lk:goals:guest", JSON.stringify(slot));
  }, goals);
  await page.goto("/tools/planner");
}

const storedIds = (page: Page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("lk:goals:guest")!).data.goals.map(
      (goal: { id: string }) => goal.id,
    ),
  );

test("reached goals clear from a prompt, on Save", async ({ page }) => {
  await gotoPlanner(page);
  const prompt = page.getByText("1 goal reached");
  const clear = page.getByRole("button", { name: "Clear", exact: true });
  await expect(prompt).toBeVisible();

  // Nothing is gone until Save, and Cancel brings it back.
  await clear.click();
  await expect(prompt).toHaveCount(0);
  expect(await storedIds(page)).toEqual(["done", "open"]);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(prompt).toBeVisible();

  await clear.click();
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect.poll(() => storedIds(page)).toEqual(["open"]);
  await expect(prompt).toHaveCount(0);
});

const rift = (id: number, name: string, place: string, days: string[]) => ({
  id,
  name,
  icon: `UI_ItemIcon_${id}`,
  rankLevel: 4,
  sources: [{ kind: "domain", name: place, days }],
});
/** Weapon `id` costs `items` to ascend once. */
const weapon = (id: number, name: string, items: [number, number][]) => ({
  id,
  name,
  rankLevel: 4,
  weaponPromoteId: id,
  icon: "",
  promotes: [
    { promoteLevel: 0, mora: 0, unlockMaxLevel: 20, items: [] },
    {
      promoteLevel: 1,
      mora: 500,
      unlockMaxLevel: 40,
      items: items.map(([id, count]) => ({ id, count })),
    },
  ],
});
const ascend = (weapon_id: number, starred: boolean) => ({
  id: `w${weapon_id}`,
  kind: "weapon",
  weapon_id,
  start: { level: 20, ascension: 0 },
  target: { level: 20, ascension: 1 },
  ...(starred ? { starred } : {}),
});

/** Thursday. Two swords share a material, and only the second is starred. */
async function gotoMaterials(
  page: Page,
  goals: object[],
  selectedId: string | null = null,
) {
  await page.clock.setFixedTime(new Date("2026-12-24T18:00:00Z"));
  await installApiMocks(page);
  await page.route("**/api/upgrade-costs*", (route) =>
    route.fulfill({
      json: {
        characters: [],
        weapons: [
          weapon(1, "First Sword", [
            [11, 2],
            [12, 4],
          ]),
          weapon(2, "Second Sword", [
            [11, 3],
            [13, 6],
          ]),
        ],
        materials: {
          11: rift(11, "Tile", "Thursday Domain", ["Mon", "Thu", "Sun"]),
          12: rift(12, "Tooth", "Friday Domain", ["Tue", "Fri", "Sun"]),
          13: {
            id: 13,
            name: "Slime",
            icon: "UI_ItemIcon_13",
            rankLevel: 1,
            sources: [{ kind: "common", name: "Slimes" }],
          },
          202: { id: 202, name: "Mora", icon: "UI_ItemIcon_202", rankLevel: 3 },
        },
        curves: {
          avatarLevelExp: [],
          weaponLevelExpByRarity: { 4: Array(91).fill(100) },
          avatarExpItems: [],
          weaponExpItems: [],
        },
      },
    }),
  );
  await page.addInitScript(
    (saved) => {
      const data = { version: 1, ...saved };
      const slot = { v: 1, data, dirty: false, server: { state: "unseen" } };
      localStorage.setItem("lk:goals:guest", JSON.stringify(slot));
    },
    { goals, selectedId },
  );
  await page.goto("/tools/planner");
}

test("opens on today's domains, and a card shows who needs it", async ({
  page,
}) => {
  await gotoMaterials(page, [ascend(1, false), ascend(2, false)]);
  await expect(page.getByRole("tab", { selected: true })).toHaveText(
    /Domains\s*2/,
  );
  await expect(page.locator(".day h3")).toHaveText(["Open today · Thu", "Fri"]);

  const card = page.getByRole("button", { name: /^Thursday Domain/ });
  await expect(card).toContainText("5");
  await card.click();
  await expect(card).toHaveAttribute("aria-expanded", "true");
  const who = page.getByRole("list", { name: /need Thursday Domain/ });
  await expect(who.getByRole("img")).toHaveCount(2);
  await expect(who.getByRole("img", { name: "Second Sword" })).toBeVisible();
  // No row, or name, for each material.
  await expect(page.locator(".needs")).toHaveText("Open Mon, Thu and Sun");
  await expect(page.getByText("Open Mon, Thu and Sun")).toBeVisible();

  await page.getByRole("tab", { name: "Domains" }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: /^Enemies/ })).toBeFocused();
  await expect(page.getByRole("button", { name: /^Slimes/ })).toContainText(
    "6",
  );
});

test("starred counts only starred goals", async ({ page }) => {
  await gotoMaterials(page, [ascend(1, false), ascend(2, true)]);
  await page.getByRole("button", { name: "Starred 1" }).click();
  await expect(
    page.getByRole("button", { name: /^Thursday Domain/ }),
  ).toContainText("3");
  await expect(
    page.getByRole("button", { name: /^Friday Domain/ }),
  ).toHaveCount(0);
});

test("a new player is asked for a goal first", async ({ page }) => {
  await gotoMaterials(page, []);
  await page.getByRole("button", { name: "Add a goal" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Weapon", exact: true }).click();
  await dialog.getByRole("button", { name: /Second Sword/ }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tablist")).toBeVisible();
});

test("phones keep goals in a strip, with the full list behind it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoMaterials(page, [ascend(1, false), ascend(2, true)]);
  await expect(page.locator(".strip .goal")).toHaveCount(2);
  await page.getByRole("button", { name: "See all 2" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Star First Sword" })
    .click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".strip .star")).toHaveCount(2);
});

test("widening the window closes the full goal list for good", async ({
  page,
}) => {
  const phone = { width: 390, height: 844 };
  await page.setViewportSize(phone);
  await gotoMaterials(page, [ascend(1, false)]);
  await page.getByRole("button", { name: "See all 1" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize(phone);
  await expect(page.locator(".strip")).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("picking a goal shows only its materials, until it's picked again", async ({
  page,
}) => {
  // Saved as selected on the last visit: the page still opens on every goal.
  await gotoMaterials(page, [ascend(1, false), ascend(2, true)], "w2");
  const title = page.locator(".materials .section-title");
  const row = page.locator(".goal-select").filter({ hasText: "Second Sword" });
  const thursday = page.getByRole("button", { name: /^Thursday Domain/ });
  await expect(title).toHaveText(/^\s*Materials/);
  await expect(row).toHaveAttribute("aria-pressed", "false");

  await row.click();
  await expect(title).toContainText("Second Sword");
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(thursday).toContainText("3");
  await expect(
    page.getByRole("button", { name: /^Friday Domain/ }),
  ).toHaveCount(0);

  // Editing other goals leaves the view alone.
  await page.getByRole("button", { name: /^Star First Sword/ }).click();
  await page
    .getByRole("button", { name: /^Reorder First Sword/ })
    .press("ArrowDown");
  await page.locator(".goal-item").filter({ hasText: "First Sword" }).hover();
  await page.getByRole("button", { name: "Configure First Sword" }).click();
  await page.getByRole("button", { name: "Looks good" }).click();
  await expect(title).toContainText("Second Sword");

  await row.click();
  await expect(title).toHaveText(/^\s*Materials/);
  await row.click();
  await page.getByRole("button", { name: "All 2" }).click();
  await expect(thursday).toContainText("5");

  await row.click();
  await page.reload();
  await expect(title).toHaveText(/^\s*Materials/);
});

test("removing the goal being shown goes back to every goal for good", async ({
  page,
}) => {
  await gotoMaterials(page, [ascend(1, false), ascend(2, true)]);
  const title = page.locator(".materials .section-title");
  await page.locator(".goal-select").filter({ hasText: "Second" }).click();
  await expect(title).toContainText("Second Sword");
  await page.getByRole("button", { name: "Remove Second Sword" }).click();
  await expect(title).toHaveText(/^\s*Materials/);
  await page.getByRole("button", { name: "Keep Second Sword" }).click();
  await expect(page.getByRole("button", { name: "All 2" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("phones show one goal's materials from its edit dialog", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoMaterials(page, [ascend(1, false), ascend(2, true)]);
  const title = page.locator(".materials .section-title");
  await page.getByRole("button", { name: /^Configure Second Sword/ }).click();
  await page.getByRole("button", { name: "Show materials" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(title).toContainText("Second Sword");
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(title).toHaveText(/^\s*Materials/);
});
