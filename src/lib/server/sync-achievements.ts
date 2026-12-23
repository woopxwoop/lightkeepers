/**
 * The player's achievements for the companion app (docs/sync-achievements.md):
 * what the Achievements page shows, already worded and sorted.
 */
import { assetUrl } from "#lib/asset-urls.js";
import type { Achievements } from "#lib/definitions.js";
import type { AchievementCatalog } from "#lib/roster/achievement-catalog.js";
import {
  achievementGroups,
  achievementRows,
  primogemsLeft,
  type AchievementShow,
} from "#lib/roster/achievements-view.js";

/** Null achievements when the app has never uploaded any. */
export function syncAchievements(
  catalog: AchievementCatalog,
  saved: Achievements | null,
) {
  if (!saved) return { achievements: null };
  const [all, ...groups] = achievementGroups(catalog, saved);
  const rows = (show: AchievementShow) =>
    achievementRows(catalog, saved, show).map(({ category, ...row }) => ({
      ...row,
      category: category.id,
    }));
  return {
    achievements: {
      done: all.done,
      total: all.total,
      primogemsLeft: primogemsLeft(catalog, saved),
      categories: groups.flatMap(({ category, done, total }) =>
        category
          ? [
              {
                id: category.id,
                name: category.name,
                icon: assetUrl(category.icon),
                done,
                total,
              },
            ]
          : [],
      ),
      todo: rows("todo"),
      finished: rows("done"),
    },
  };
}
