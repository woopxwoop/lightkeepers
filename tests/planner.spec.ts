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
