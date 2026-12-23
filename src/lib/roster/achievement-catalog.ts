/**
 * The game's achievements: names, categories, tiers and rewards. Loaded on
 * demand (about 70 KB compressed), by the Achievements page and for the
 * companion app.
 */

export type AchievementCategory = {
  id: number;
  name: string;
  /** `UI_AchievementIcon_*` stem, for `assetUrl()`. */
  icon: string;
};

export type AchievementTier = {
  id: number;
  description: string;
  /** The count that finishes it; 1 for a one-off. */
  total: number;
  primogems: number;
};

export type AchievementCatalog = {
  /** In the game's order. */
  categories: AchievementCategory[];
  /** One entry per name, with its one to three tiers in order. */
  achievements: { category: number; name: string; tiers: AchievementTier[] }[];
};

export async function achievementCatalog(): Promise<AchievementCatalog> {
  const mod = await import("#lib/data/achievements.json");
  return mod.default;
}
