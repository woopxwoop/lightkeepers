import { plain } from "./live.ts";

/** What the site sends (`docs/sync-achievements.md` there), counted, worded and sorted. */
export type Achievements = {
  done: number;
  total: number;
  primogemsLeft: number;
  /** Complete ones last. */
  categories: Category[];
  /** The next tier of each unfinished achievement, closest to finished first. */
  todo: Achievement[];
  /** The highest finished tier of each, newest first. */
  finished: Achievement[];
};

export type Category = {
  id: number;
  name: string;
  icon: string | null;
  done: number;
  total: number;
};

export type Achievement = {
  id: number;
  category: number;
  name: string;
  description: string;
  primogems: number;
  tiers: { done: number; total: number };
  /** Null for one-offs and finished ones. `part` is 0 to 1. */
  progress: { label: string; part: number } | null;
  /** Unix seconds. Null when unfinished or the game has no date. */
  finishedAt: number | null;
};

/**
 * Those in the category, or in any when it is null, with every word searched
 * for in the name or description. In the site's order.
 */
export function filter(rows: Achievement[], category: number | null, search: string) {
  const words = plain(search).split(" ").filter(Boolean);
  return rows.filter((row) => {
    if (category !== null && row.category !== category) return false;
    if (!words.length) return true;
    const text = plain(`${row.name} ${row.description}`);
    return words.every((word) => text.includes(word));
  });
}
