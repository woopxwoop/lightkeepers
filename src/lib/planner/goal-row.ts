import { assetUrl } from "#lib/asset-urls.js";
import type { CalculatorGoal } from "#lib/types/calculator-goals.js";
import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";
import { maxLevelForAscension } from "#lib/planner/upgrade-costs.js";
import {
  characterHeadshotUrl,
  type EmoteChoices,
} from "#lib/characters/emotes.js";

/** Square icon for a planner goal row. */
export function goalRowIcon(
  goal: CalculatorGoal,
  catalog: UpgradeCostsCatalog | null,
  emotes: EmoteChoices,
): string | null {
  if (goal.kind === "character")
    return characterHeadshotUrl(emotes, goal.name_id);
  const icon = catalog?.weapons.find((w) => w.id === goal.weapon_id)?.icon;
  return assetUrl(icon ?? null);
}

/** Level / talent line under the goal name. */
export function goalRowSummary(
  goal: CalculatorGoal,
  catalog: UpgradeCostsCatalog | null,
): string {
  const promotes =
    goal.kind === "character"
      ? (catalog?.characters.find((c) => c.name_id === goal.name_id)
          ?.promotes ?? [])
      : (catalog?.weapons.find((w) => w.id === goal.weapon_id)?.promotes ?? []);
  const cap = (ascension: number) => maxLevelForAscension(promotes, ascension);
  const from = `${goal.start.level}/${cap(goal.start.ascension)}`;
  const to = `${goal.target.level}/${cap(goal.target.ascension)}`;
  const parts: string[] = [];
  if (from !== to) parts.push(`Lv ${from} → ${to}`);
  if (goal.kind === "character") {
    const s = goal.start.talents;
    const t = goal.target.talents;
    const before = `${s.normal}/${s.skill}/${s.burst}`;
    const after = `${t.normal}/${t.skill}/${t.burst}`;
    if (before !== after) parts.push(`${before} → ${after}`);
  }
  // A goal with nothing to raise still says where it is.
  return parts.join(", ") || `Lv ${from}`;
}
