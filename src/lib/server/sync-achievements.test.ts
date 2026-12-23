/**
 * Achievements for the companion app (docs/sync-achievements.md).
 *
 * The rule, on random lists: every achievement tier the player finished counts
 * as done and no other, in the totals, the categories, the Primogems and the
 * two lists alike.
 *
 * Run: pnpm exec tsx --test src/lib/server/sync-achievements.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { Achievements } from "../definitions.ts";
import {
  achievementCatalog,
  type AchievementCatalog,
} from "../roster/achievement-catalog.ts";
import { prng } from "../testing/prng.ts";
import { syncAchievements } from "./sync-achievements.ts";

const tier = (id: number, total: number, description: string) => ({
  id,
  total,
  description,
  primogems: 5,
});
const example: AchievementCatalog = {
  categories: [
    { id: 1, name: "The Art of Adventure", icon: "UI_AchievementIcon_A002" },
    { id: 0, name: "Wonders of the World", icon: "UI_AchievementIcon_O001" },
  ],
  achievements: [
    {
      category: 0,
      name: "Made-up series",
      tiers: [tier(10, 5, "Open 5 chests."), tier(11, 50, "Open 50 chests.")],
    },
    { category: 0, name: "Made-up feat", tiers: [tier(1, 1, "Do it once.")] },
    { category: 1, name: "Made-up trip", tiers: [tier(20, 1, "Go there.")] },
  ],
};

describe("syncAchievements", () => {
  it("matches the documented example", () => {
    const answer = syncAchievements(example, {
      finished: [{ id: 10, finishedAt: 1_700_000_000 }, { id: 20 }],
      inProgress: [{ id: 11, progress: 45, total: 50 }],
    });
    const documented = JSON.parse(
      readFileSync(
        new URL(
          "../../../docs/sync-achievements.example.json",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    assert.deepEqual(JSON.parse(JSON.stringify(answer)), documented);
  });

  it("says when nothing was uploaded, instead of none finished", () => {
    assert.deepEqual(syncAchievements(example, null), { achievements: null });
  });

  it("counts exactly what the player finished, everywhere", async () => {
    const catalog = await achievementCatalog();
    const byName = catalog.achievements;
    for (let seed = 0; seed < 60; seed++) {
      const { int } = prng(seed);
      const odds = 1 + int(6);
      const finished = new Set<number>();
      const saved: Achievements = { finished: [], inProgress: [] };
      for (const { id, total } of byName.flatMap(({ tiers }) => tiers)) {
        if (int(odds) === 0) {
          finished.add(id);
          saved.finished.push(
            int(5) ? { id, finishedAt: 1 + int(1e9) } : { id },
          );
        } else if (int(3) === 0) {
          saved.inProgress.push({ id, progress: int(total * 2), total });
        }
      }
      // Newer than the catalog: counted nowhere.
      saved.finished.push({ id: 999_999 });

      const { achievements } = syncAchievements(catalog, saved);
      assert.ok(achievements);
      const at = `seed ${seed}`;
      const tiers = byName.flatMap((entry) => entry.tiers);
      assert.equal(achievements.done, finished.size, at);
      assert.equal(achievements.total, tiers.length, at);
      let gems = 0;
      for (const { id, primogems } of tiers) {
        if (!finished.has(id)) gems += primogems;
      }
      assert.equal(achievements.primogemsLeft, gems, at);
      assert.equal(achievements.categories.length, catalog.categories.length);
      for (const category of achievements.categories) {
        const own = byName
          .filter((entry) => entry.category === category.id)
          .flatMap((entry) => entry.tiers);
        assert.equal(category.total, own.length, at);
        assert.equal(
          category.done,
          own.filter(({ id }) => finished.has(id)).length,
          at,
        );
      }

      const { todo, finished: done } = achievements;
      const known = new Set(achievements.categories.map(({ id }) => id));
      assert.ok(
        [...todo, ...done].every((row) => known.has(row.category)),
        at,
      );
      assert.ok(
        todo.every(({ id }) => !finished.has(id)),
        at,
      );
      assert.ok(
        done.every(({ id }) => finished.has(id)),
        at,
      );
      const has = (entry: (typeof byName)[number], done: boolean) =>
        entry.tiers.some(({ id }) => finished.has(id) === done);
      assert.equal(todo.length, byName.filter((e) => has(e, false)).length, at);
      assert.equal(done.length, byName.filter((e) => has(e, true)).length, at);
    }
  });
});
