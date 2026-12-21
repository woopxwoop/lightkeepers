/**
 * Run: pnpm exec tsx --test src/lib/roster/achievements-view.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Achievements } from "../definitions.ts";
import {
  achievementCatalog,
  type AchievementCatalog,
} from "./achievement-catalog.ts";
import {
  achievementGroups,
  achievementRows,
  filterAchievementRows,
  primogemsLeft,
} from "./achievements-view.ts";

const tier = (id: number, total: number, description = `Do ${total}.`) => ({
  id,
  total,
  description,
  primogems: 5,
});

const catalog: AchievementCatalog = {
  categories: [
    { id: 1, name: "Travails", icon: "UI_AchievementIcon_A001" },
    { id: 0, name: "Wonders", icon: "UI_AchievementIcon_O001" },
  ],
  achievements: [
    { category: 0, name: "One-off", tiers: [tier(1, 1)] },
    { category: 0, name: "Glider", tiers: [tier(2, 80_000, "Glide 80s.")] },
    {
      category: 0,
      name: "Series",
      tiers: [tier(10, 5), tier(11, 50), tier(12, 2_000)],
    },
    { category: 1, name: "Complete", tiers: [tier(20, 1)] },
  ],
};

const saved: Achievements = {
  // 999 is newer than the catalog.
  finished: [{ id: 10, finishedAt: 100 }, { id: 20 }, { id: 999 }],
  inProgress: [
    { id: 2, progress: 20_000, total: 80_000 },
    { id: 11, progress: 45, total: 50 },
    { id: 12, progress: 45, total: 2_000 },
  ],
};

describe("achievementGroups", () => {
  it("counts every tier and puts complete categories last", () => {
    assert.deepEqual(
      achievementGroups(catalog, saved).map(({ category, done, total }) => [
        category?.name,
        done,
        total,
      ]),
      [
        [undefined, 2, 6],
        ["Wonders", 1, 5],
        ["Travails", 1, 1],
      ],
    );
  });
});

describe("primogemsLeft", () => {
  it("adds up unfinished tiers", () => {
    assert.equal(primogemsLeft(catalog, saved), 20);
  });
});

describe("achievementRows", () => {
  it("shows the next tier, closest to finished first", () => {
    assert.deepEqual(
      achievementRows(catalog, saved, "todo").map((row) => [
        row.id,
        row.tiers.done,
        row.progress?.label,
      ]),
      [
        [11, 1, "45 / 50"],
        [2, 0, "25%"],
        [1, 0, undefined],
      ],
    );
  });

  it("starts at zero when the game sent no progress", () => {
    const rows = achievementRows(catalog, { ...saved, inProgress: [] }, "todo");
    assert.equal(rows.find(({ id }) => id === 11)?.progress?.label, "0 / 50");
  });

  it("lists the highest finished tier, undated last", () => {
    assert.deepEqual(
      achievementRows(catalog, saved, "done").map((row) => [
        row.id,
        row.finishedAt,
        row.progress,
      ]),
      [
        [10, 100, null],
        [20, null, null],
      ],
    );
  });
});

describe("filterAchievementRows", () => {
  const rows = achievementRows(catalog, saved, "todo");
  const names = (category: number | null, search: string) =>
    filterAchievementRows(rows, category, search).map(({ name }) => name);

  it("matches category, name and description", () => {
    assert.deepEqual(names(1, ""), []);
    assert.deepEqual(names(0, " SERIES "), ["Series"]);
    assert.deepEqual(names(null, "80s"), ["Glider"]);
  });
});

describe("achievements.json", () => {
  it("has unique ids, known categories and no leftover markup", async () => {
    const { categories, achievements } = await achievementCatalog();
    const known = new Set(categories.map(({ id }) => id));
    const tiers = achievements.flatMap((a) => a.tiers);
    assert.equal(new Set(tiers.map(({ id }) => id)).size, tiers.length);
    assert.ok(achievements.every((a) => a.name && known.has(a.category)));
    assert.ok(tiers.every((t) => t.total > 0 && t.primogems > 0));
    assert.deepEqual(
      tiers.filter((t) => !t.description || /[{}<>#]/.test(t.description)),
      [],
    );
  });
});
