/** The Planner with saved material amounts (ADR-0044). All names are made up. */
import { test, expect, type Page } from "@playwright/test";
import { installApiMocks } from "./helpers";

const DAYS = ["Mon", "Thu", "Sun"];
const material = (
  id: number,
  name: string,
  source?: object,
  craftIntoId?: number,
) => ({
  id,
  name,
  icon: `UI_ItemIcon_${id}`,
  rankLevel: craftIntoId ? 2 : 3,
  sources: source ? [source] : [],
  ...(craftIntoId ? { craftIntoId } : {}),
});
const domain = { kind: "domain", name: "Thursday Domain", days: DAYS };

const COSTS = {
  characters: [],
  weapons: [
    { id: 1, name: "First Sword", items: { 11: 6, 12: 4, 13: 2 } },
    { id: 2, name: "Second Sword", items: { 12: 4, 14: 5 } },
  ].map(({ items, ...weapon }) => ({
    ...weapon,
    rankLevel: 4,
    weaponPromoteId: weapon.id,
    icon: "",
    promotes: [
      { promoteLevel: 0, mora: 0, unlockMaxLevel: 20, items: [] },
      {
        promoteLevel: 1,
        mora: 100_000,
        unlockMaxLevel: 40,
        items: Object.entries(items).map(([id, count]) => ({
          id: Number(id),
          count,
        })),
      },
    ],
  })),
  materials: Object.fromEntries(
    [
      material(11, "Test Fragment", domain, 12),
      material(12, "Test Chunk", domain),
      material(13, "Slime", { kind: "common", name: "Slimes" }),
      material(14, "Test Flower"),
      material(202, "Mora"),
      material(104011, "Small Ore"),
      material(104013, "Large Ore"),
    ].map((meta) => [meta.id, meta]),
  ),
  curves: {
    avatarLevelExp: [],
    weaponLevelExpByRarity: { 4: Array(91).fill(1000) },
    avatarExpItems: [],
    weaponExpItems: [
      { id: 104011, count: 0, exp: 400 },
      { id: 104013, count: 0, exp: 10_000 },
    ],
  },
};
/** Needs 6 fragments, 8 chunks, 2 slimes, 5 flowers, 200k Mora and 4 ores. */
const GOALS = [1, 2].map((weapon_id) => ({
  id: `w${weapon_id}`,
  kind: "weapon",
  weapon_id,
  start: { level: 20, ascension: 0 },
  target: { level: 40, ascension: 1 },
}));
const ENOUGH = {
  11: 6,
  12: 8,
  13: 2,
  14: 5,
  202: 200_000,
  104011: 0,
  104013: 4,
};

/** Signed in on a Thursday, with these amounts saved two days ago. */
async function gotoPlanner(
  page: Page,
  materials: Record<string, number> | null | "down",
) {
  await page.clock.setFixedTime(new Date("2026-12-24T18:00:00Z"));
  await installApiMocks(page);
  await page.route("**/api/auth/get-session*", (r) =>
    r.fulfill({
      json: {
        user: { id: "u1", name: "Test", email: "test@example.com" },
        session: { userId: "u1", id: "s1" },
      },
    }),
  );
  await page.route("**/api/upgrade-costs*", (r) => r.fulfill({ json: COSTS }));
  await page.route("**/api/calculator-goals", (r) =>
    r.fulfill({ json: { account: "u1", goals: GOALS, rev: "1" } }),
  );
  await page.route("**/api/roster/materials", (r) =>
    materials === "down"
      ? r.fulfill({ status: 500, body: "" })
      : r.fulfill({
          json: {
            account: "u1",
            saved: materials && {
              materials,
              updatedAt: "2026-12-22T18:00:00Z",
            },
            removedAt: null,
          },
        }),
  );
  await page.goto("/tools/planner");
  await expect(page.locator(".goal-item")).toHaveCount(2);
}
const title = (page: Page) => page.locator(".materials .section-title");
const card = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name}`) });
const craft = (page: Page) =>
  page.getByRole("switch", { name: "Craft spare materials" });
const done = (page: Page) => page.getByRole("button", { name: /^Done/ });

test("shows what is missing, and moves the rest to Done", async ({ page }) => {
  await gotoPlanner(page, { ...ENOUGH, 11: 9, 12: 5, 14: 1 });
  await expect(title(page)).toHaveText(/Materials\s*· 2 left/);
  await expect(
    page.getByRole("link", { name: "Amounts from 2 days ago" }),
  ).toHaveAttribute("href", "/settings#import");
  await expect(page.getByText("Add your materials")).toHaveCount(0);

  // Fragments are done, so the card has only the chunks.
  const thursday = card(page, "Thursday Domain");
  await expect(thursday.locator(".amount")).toHaveCount(1);
  await expect(thursday.locator(".amount")).toContainText("3");
  await thursday.click();
  // Only the goals that need the chunks, without amounts.
  const who = page.getByRole("list", { name: /need Thursday Domain/ });
  await expect(who.getByRole("img")).toHaveCount(2);
  await expect(page.locator(".needs")).toHaveText("Open Mon, Thu and Sun");
  await expect(done(page)).toContainText("1");
  await done(page).click();
  await expect(page.locator("#done-materials img")).toHaveAttribute(
    "alt",
    "Test Fragment",
  );

  // A kind that is done keeps its tab, so its materials can still be found.
  await page.getByRole("tab", { name: /^Enemies/ }).click();
  await expect(page.locator(".card")).toHaveCount(0);
  await expect(done(page)).toContainText("1");
});

test("the crafting switch counts spares, and is remembered", async ({
  page,
}) => {
  await gotoPlanner(page, { ...ENOUGH, 11: 12, 12: 6 });
  await expect(card(page, "Thursday Domain")).toContainText("2");
  await craft(page).click();
  // 6 spare fragments make the 2 missing chunks: nothing is left.
  await expect(title(page)).toHaveText(/Materials\s*· all done/);
  await page.reload();
  await expect(title(page)).toHaveText(/all done/);
  // The switch stays while crafting is what finished it.
  await expect(craft(page)).toBeChecked();
  await craft(page).click();
  await expect(title(page)).toHaveText(/· 1 left/);
});

test("without spares it opens on the kind that is short again", async ({
  page,
}) => {
  await gotoPlanner(page, { ...ENOUGH, 13: 0, 14: 11 });
  // Six spare flowers make the two missing slimes.
  const costs = structuredClone(COSTS);
  Object.assign(costs.materials["14"]!, { craftIntoId: 13, rankLevel: 2 });
  await page.route("**/api/upgrade-costs*", (r) => r.fulfill({ json: costs }));
  await page.reload();
  const selected = page.getByRole("tab", { selected: true });
  await expect(selected).toHaveText(/Enemies\s*1/);
  await craft(page).click();
  await expect(title(page)).toHaveText(/all done/);
  // After a reload no kind was picked.
  await page.reload();
  await expect(title(page)).toHaveText(/all done/);
  await craft(page).click();
  await expect(selected).toHaveText(/Enemies\s*1/);
});

test("amounts count to what the switch changes, unless motion is reduced", async ({
  page,
}) => {
  // Has 4 of 8 chunks, and 3 spare fragments to make one more.
  await gotoPlanner(page, { ...ENOUGH, 11: 9, 12: 4 });
  const bar = card(page, "Thursday Domain").locator(".bar span");
  await expect(bar).toHaveAttribute("style", /width: 50%/);
  /** Widths the bar goes through while `change` happens. */
  const widths = async (change: () => Promise<void>, end: RegExp) => {
    const seen = await bar.evaluateHandle((el: HTMLElement) => {
      const list: number[] = [];
      new MutationObserver(() => list.push(parseFloat(el.style.width))).observe(
        el,
        { attributeFilter: ["style"] },
      );
      return list;
    });
    await change();
    await expect(bar).toHaveAttribute("style", end);
    return seen.jsonValue();
  };
  const between = (list: number[]) => list.filter((w) => w > 50 && w < 62.5);

  await expect(async () => {
    if (await craft(page).isChecked()) await craft(page).click();
    await expect(bar).toHaveAttribute("style", /width: 50%/);
    const seen = await widths(() => craft(page).click(), /width: 62.5%/);
    expect(between(seen).length).toBeGreaterThan(0);
  }).toPass();
  await expect(card(page, "Thursday Domain")).toContainText("3");

  await craft(page).click();
  await expect(bar).toHaveAttribute("style", /width: 50%/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const still = await widths(() => craft(page).click(), /width: 62.5%/);
  expect(between(still)).toEqual([]);
});

test("everything done leaves one list, with Mora and EXP first", async ({
  page,
}) => {
  await gotoPlanner(page, ENOUGH);
  await expect(title(page)).toHaveText(/Materials\s*· all done/);
  await expect(page.getByRole("tablist")).toHaveCount(0);
  await expect(craft(page)).toHaveCount(0);
  await done(page).click();
  const items = page.locator("#done-materials img");
  await expect(items).toHaveCount(6);
  await expect(items.first()).toHaveAttribute("alt", "Mora");
  await expect(page.locator("#done-materials")).toContainText("200K");
});

test("an amount nobody knows is a question mark, never done", async ({
  page,
}) => {
  await gotoPlanner(page, { 11: 6, 12: 8, 13: 2, 202: 50_000, 104013: 1 });
  // Domains and Enemies are done, so it opens on the first tab with work.
  await expect(page.getByRole("tab", { selected: true })).toHaveText(
    /Specialties and gems\s*1/,
  );
  const flower = card(page, "Test Flower");
  await expect(flower).toContainText("? / 5");
  await expect(flower.locator(".bar")).toHaveCount(0);
  await page.getByRole("tab", { name: "Mora and EXP" }).click();
  await expect(card(page, "Mora")).toContainText("150,000");
  await expect(card(page, "Weapon EXP")).toContainText("? / 4");
});

test("one goal shows only what it is missing", async ({ page }) => {
  await gotoPlanner(page, { ...ENOUGH, 12: 1 });
  await page.locator(".goal-select").filter({ hasText: "Second" }).click();
  await expect(title(page)).toHaveText(/Second Sword\s*· 1 left/);
  await expect(card(page, "Thursday Domain")).toContainText("3");
});

test("another goal opens on what it still needs, not on a finished kind", async ({
  page,
}) => {
  await gotoPlanner(page, { ...ENOUGH, 12: 1, 13: 0 });
  const selected = page.getByRole("tab", { selected: true });
  await page.getByRole("tab", { name: /^Enemies/ }).click();
  await page.getByRole("tab", { name: /^Specialties/ }).click();
  await expect(selected).toHaveText(/Specialties and gems\s*0/);
  await page.locator(".goal-select").filter({ hasText: "Second" }).click();
  await expect(selected).toHaveText(/Domains\s*1/);
});

test("without amounts it shows totals, and how to add them", async ({
  page,
}) => {
  await gotoPlanner(page, null);
  await expect(title(page)).toHaveText(/Materials\s*· 4$/);
  await expect(craft(page)).toHaveCount(0);
  await expect(card(page, "Thursday Domain")).toContainText("8");
  await page.getByRole("link", { name: "Add your materials" }).click();
  await expect(page).toHaveURL(/\/settings#import$/);
});

test("doesn't ask for materials when the saved ones can't be read", async ({
  page,
}) => {
  await gotoPlanner(page, "down");
  await expect(title(page)).toHaveText(/Materials\s*· 4$/);
  await expect(page.getByText("Add your materials")).toHaveCount(0);
});
