import { skillIconUrl, talentIconUrl } from "#lib/asset-urls.js";
import type { CharacterKit } from "#lib/types/character-kit.js";

/** Kit icon strip passed into InvestmentBuildCard. */
export type InvestmentBuildKitIcons = {
  constellations: { index: number; name: string; icon: string | null }[];
  talents: {
    auto: string | null;
    skill: string | null;
    burst: string | null;
  };
};

/** Map a CDN kit into the icon strip InvestmentBuildCard expects. */
export function kitIconsFromCharacterKit(
  kit: Pick<CharacterKit, "skills" | "constellations">,
): InvestmentBuildKitIcons {
  // Skills use UI_SkillIcon_*; constellations / passives use UI_Talent_*.
  const byType = Object.fromEntries(
    kit.skills.map((s) => [s.type, skillIconUrl(s.icon)]),
  );
  return {
    constellations: [...kit.constellations]
      .sort((a, b) => a.index - b.index)
      .map((c) => ({
        index: c.index,
        name: c.name,
        icon: talentIconUrl(c.icon),
      })),
    talents: {
      auto: byType.normal ?? null,
      skill: byType.skill ?? null,
      burst: byType.burst ?? null,
    },
  };
}

/** Sheet row key matches a GOOD key from ``relevantKeys``. */
export function sheetRowIsRelevant(rowKey: string, rel: Set<string>): boolean {
  if (rel.has(rowKey)) return true;
  if (rowKey === "hp") return rel.has("hp") || rel.has("hp_");
  if (rowKey === "atk") return rel.has("atk") || rel.has("atk_");
  if (rowKey === "def") return rel.has("def") || rel.has("def_");
  if (rowKey === "critRate") return rel.has("critRate_");
  if (rowKey === "critDMG") return rel.has("critDMG_");
  if (rowKey === "enerRech") return rel.has("enerRech_");
  if (rowKey === "heal") return rel.has("heal_");
  if (rowKey === "eleMas") return rel.has("eleMas");
  return false;
}


export type SheetRow = { key: string; label: string; value: number };

const SCALING_KEYS = ["hp", "atk", "def"] as const;
const ALWAYS_KEYS = new Set(["critRate", "critDMG", "enerRech"]);
const FIXED_KEYS = new Set([...SCALING_KEYS, "eleMas", "heal", ...ALWAYS_KEYS]);
/** Elemental Mastery only earns a row below this when a goal asks for it. */
const EM_SHOWN_FROM = 100;

/**
 * Rows for a team's stat card: the stats that matter for this character, not
 * a fixed list. CRIT and Energy Recharge always; the stat she scales on (from
 * the goals, else her main stats, else ATK); Elemental Mastery and healing
 * only when they carry real value or a goal asks; her top DMG bonus. Goal
 * stats come back marked so the card can tint them. Sheet order is kept.
 */
export function goalSheetRows(
  rows: readonly SheetRow[],
  isGoal: (key: string) => boolean,
  mainStats: readonly string[],
): (SheetRow & { goal: boolean })[] {
  const goalScaling = SCALING_KEYS.filter((k) => isGoal(k));
  const mainScaling = SCALING_KEYS.filter((k) => mainStats.includes(`${k}_`));
  const scaling = new Set<string>(
    goalScaling.length ? goalScaling : mainScaling.length ? mainScaling : ["atk"],
  );
  const topDmg = rows
    .filter((r) => !FIXED_KEYS.has(r.key) && r.value > 0)
    .sort((a, b) => b.value - a.value)[0]?.key;

  return rows
    .filter((r) => {
      if (isGoal(r.key)) return true;
      if (ALWAYS_KEYS.has(r.key) || scaling.has(r.key)) return true;
      if (r.key === "eleMas") return r.value >= EM_SHOWN_FROM;
      if (r.key === "heal") return r.value > 0;
      if (SCALING_KEYS.includes(r.key as never)) return false;
      return r.key === topDmg;
    })
    .map((r) => ({ ...r, goal: isGoal(r.key) }));
}
