import { test, expect, type Page } from "@playwright/test";
import { installApiMocks } from "./helpers";

const config = (normal: number, skill: number, burst: number) => ({
  level: 90,
  ascension: 6,
  talents: { normal, skill, burst },
});

const promotes = [20, 40, 50, 60, 70, 80, 90].map((unlockMaxLevel, i) => ({
  promoteLevel: i,
  mora: 0,
  unlockMaxLevel,
  items: [],
}));

const track = { proudSkillGroupId: 1, levels: [] };

const catalog = {
  characters: [
    {
      name_id: "Furina",
      game_id: 1,
      name: "Furina",
      element: "Hydro",
      avatarPromoteId: 1,
      promotes,
      talents: { normal: track, skill: track, burst: track },
    },
  ],
  weapons: [],
  materials: {},
  curves: {
    avatarLevelExp: Array(91).fill(0),
    weaponLevelExpByRarity: {},
    avatarExpItems: [],
    weaponExpItems: [],
  },
};

const drop = {
  mean_pct_drop: 10,
  median_pct_drop: 10,
  min_pct_drop: 10,
  max_pct_drop: 10,
};
const gain = (pct: number) => ({
  teams: 3,
  mean_pct_gain: pct,
  median_pct_gain: pct,
  min_pct_gain: pct,
  max_pct_gain: pct,
});

/** No `tier` fields, like the live data: the built-in cutoffs decide. */
const index = {
  characters: {
    Furina: {
      key: "Furina",
      weapons: [],
      sets: [],
      main_stats: { sands: [], goblet: [], circlet: [] },
      substat_rolls_liquid: { teams: 0, configs: 0, mean: {}, ranked: [] },
      talent_importance: { teams: 3, auto: drop, skill: drop, burst: drop },
      talent_crown_importance: {
        teams: 3,
        auto: gain(0.1),
        skill: gain(3.4),
        burst: gain(1.5),
      },
    },
  },
};

async function openPlanner(page: Page): Promise<void> {
  await installApiMocks(page);
  await page.route("**/api/upgrade-costs", (route) =>
    route.fulfill({ json: catalog }),
  );
  await page.route("**/api/character-index", (route) =>
    route.fulfill({ json: index }),
  );
  await page.addInitScript(
    (goals) =>
      localStorage.setItem(
        "calculatorGoals",
        JSON.stringify({ version: 1, goals, selectedId: null }),
      ),
    [
      {
        id: "g1",
        kind: "character",
        name_id: "Furina",
        start: config(1, 9, 9),
        // Burst's crown is optional, so its target stops at 9.
        target: config(9, 10, 9),
      },
    ],
  );
  await page.goto("/tools/planner");
}

for (const width of [1280, 360]) {
  test(`goals show required and optional crown gains at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await openPlanner(page);

    const crowns = page
      .getByRole("list", { name: "Crowns for Furina" })
      .getByRole("listitem");
    await expect(crowns).toHaveText([
      /Skill\s*\+3\.4%\s*Crown, \+3\.4% DPS/,
      /Burst\s*\+1\.5%\s*Optional crown, \+1\.5% DPS/,
    ]);

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}
