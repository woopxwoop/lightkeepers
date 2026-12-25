/** What the Achievements page shows, from the catalog and the player's list. */

import type { Achievements } from "#lib/definitions.js";
import type {
  AchievementCatalog,
  AchievementCategory,
} from "#lib/roster/achievement-catalog.js";

export const ACHIEVEMENT_SHOWS = ["todo", "done"] as const;
export type AchievementShow = (typeof ACHIEVEMENT_SHOWS)[number];

type Tally = { done: number; total: number };

/** A line in the category list; `category` is null for all of them. */
export type AchievementGroup = Tally & {
  category: AchievementCategory | null;
};

export type AchievementRow = {
  /** Id of the tier shown. */
  id: number;
  category: AchievementCategory;
  name: string;
  description: string;
  primogems: number;
  tiers: Tally;
  /** Null for one-offs and finished rows. `part` is 0 to 1. */
  progress: { label: string; part: number } | null;
  /** Unix seconds; null when unfinished or the game sent no date. */
  finishedAt: number | null;
};

const count = (n: number) => n.toLocaleString("en-US");

/** All, then unfinished categories, then complete ones, in the game's order. */
export function achievementGroups(
  catalog: AchievementCatalog,
  saved: Achievements,
): AchievementGroup[] {
  const finished = new Set(saved.finished.map(({ id }) => id));
  const all: AchievementGroup = { category: null, done: 0, total: 0 };
  const groups = catalog.categories.map((category) => {
    const group = { category, done: 0, total: 0 };
    for (const { category: id, tiers } of catalog.achievements) {
      if (id !== category.id) continue;
      group.done += tiers.filter((tier) => finished.has(tier.id)).length;
      group.total += tiers.length;
    }
    all.done += group.done;
    all.total += group.total;
    return group;
  });
  return [
    all,
    ...groups.filter(({ done, total }) => done < total),
    ...groups.filter(({ done, total }) => done === total),
  ];
}

export function primogemsLeft(
  catalog: AchievementCatalog,
  saved: Achievements,
): number {
  const finished = new Set(saved.finished.map(({ id }) => id));
  return catalog.achievements
    .flatMap(({ tiers }) => tiers)
    .filter(({ id }) => !finished.has(id))
    .reduce((sum, tier) => sum + tier.primogems, 0);
}

/**
 * A few counts are in units the description doesn't use (80,000 for "80s"),
 * so those show as a percentage.
 */
function progressLabel(
  progress: number,
  total: number,
  description: string,
): string {
  const named =
    total < 1000 || description.replaceAll(",", "").includes(String(total));
  return named
    ? `${count(progress)} / ${count(total)}`
    : `${Math.floor((100 * progress) / total)}%`;
}

/**
 * To do: each name's next tier, closest to finished first.
 * Done: each name's highest finished tier, newest first, undated last.
 */
export function achievementRows(
  catalog: AchievementCatalog,
  saved: Achievements,
  show: AchievementShow,
): AchievementRow[] {
  const finished = new Map(
    saved.finished.map(({ id, finishedAt }) => [id, finishedAt ?? null]),
  );
  const inProgress = new Map(
    saved.inProgress.map(({ id, progress }) => [id, progress]),
  );
  const categories = new Map(catalog.categories.map((c) => [c.id, c]));

  const rows: AchievementRow[] = [];
  for (const { category: categoryId, name, tiers } of catalog.achievements) {
    const category = categories.get(categoryId);
    const done = tiers.filter(({ id }) => finished.has(id));
    const tier =
      show === "done" ? done.at(-1) : tiers.find(({ id }) => !finished.has(id));
    if (!category || !tier) continue;

    let progress: AchievementRow["progress"] = null;
    if (show === "todo" && tier.total > 1) {
      const have = Math.min(inProgress.get(tier.id) ?? 0, tier.total);
      progress = {
        label: progressLabel(have, tier.total, tier.description),
        part: have / tier.total,
      };
    }
    rows.push({
      id: tier.id,
      category,
      name,
      description: tier.description,
      primogems: tier.primogems,
      tiers: { done: done.length, total: tiers.length },
      progress,
      finishedAt: finished.get(tier.id) ?? null,
    });
  }
  return show === "done"
    ? rows.sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))
    : rows.sort((a, b) => (b.progress?.part ?? 0) - (a.progress?.part ?? 0));
}

/** Lower case, without accents or punctuation. Spaces stay. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .toLowerCase();

/**
 * Rows in the category (null: any) with every word searched for in the name or
 * description. The desktop app searches the same way.
 */
export function filterAchievementRows(
  rows: AchievementRow[],
  category: number | null,
  search: string,
): AchievementRow[] {
  const words = plain(search).split(" ").filter(Boolean);
  return rows.filter((row) => {
    if (category !== null && row.category.id !== category) return false;
    const text = plain(`${row.name} ${row.description}`);
    return words.every((word) => text.includes(word));
  });
}
