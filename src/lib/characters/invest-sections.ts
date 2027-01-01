/**
 * The "What to invest in" cards of the Builds tab, filled in. The site's
 * `UpgradePriorities.svelte` and the companion app's builds
 * (`app-builds.ts`) show the same cards.
 */
import {
  ascensionPrioritySection,
  constellationPrioritySection,
  levelPrioritySection,
  sigWeaponPrioritySection,
  talentPrioritySection,
  talentImportanceRows,
  talentOrder,
  TALENT_SLOT_LABELS,
  TALENT_SLOT_TO_KIT,
} from "#lib/characters/character-builds.js";
import {
  kitConstellation,
  kitSkillIcon,
} from "#lib/characters/character-builds-panel.js";
import {
  investRows,
  type InvestInput,
  type InvestKind,
  type InvestRow,
} from "#lib/characters/invest-cards.js";
import {
  talentCrown,
  type TalentCrown,
} from "#lib/investment/upgrade-priority.js";
import { talentTargetsFromBuilds } from "#lib/planner/planner-targets.js";
import type { CharacterKit } from "#lib/types/character-kit.js";
import type { CharacterIndex } from "#lib/types/investment.js";
import { getUiAssetUrl } from "#lib/utils.js";

type Extras = {
  icon?: string | null;
  /** Signature weapons: names and icons come from the equipment data. */
  weaponKey?: string;
  rank?: string;
  /** Talents: what crowning (9 → 10) is worth. */
  crown?: TalentCrown | null;
  level?: number;
};

export type InvestCardRow = InvestRow & Extras;

export type InvestSection = {
  kind: InvestKind;
  title: string;
  subtitle?: string;
  /** From the build guide: there is no simulation to measure these. */
  simMissing: boolean;
  rows: InvestCardRow[];
};

type Kit = Pick<CharacterKit, "skills" | "constellations" | "rarity">;

/** Constellation and signature rows carry their gain fields under `_pct_gain`. */
function measured(row: object): Partial<InvestInput> {
  if (!("mean_pct_gain" in row)) return {};
  const r = row as {
    mean_pct_gain: number;
    median_pct_gain: number;
    min_pct_gain: number;
    max_pct_gain: number;
    teams: number;
  };
  return {
    mean: r.mean_pct_gain,
    median: r.median_pct_gain,
    min: r.min_pct_gain,
    max: r.max_pct_gain,
    teams: r.teams,
  };
}

function talents(kit: Kit, builds: CharacterIndex): InvestSection {
  const section = talentPrioritySection(builds, (type) =>
    kitSkillIcon(kit, type),
  );
  const rows: (InvestInput & Extras)[] =
    section?.source === "sim"
      ? section.rows.map((r) => ({
          ...r,
          key: r.slot,
          name: r.label,
          crown: talentCrown(builds, r.slot),
        }))
      : (section?.rows ?? []).map((r, i) => ({
          key: r.slot,
          name: r.label,
          icon: r.icon,
          rank: `${i + 1}`,
        }));
  return {
    kind: "talent",
    title: "Talents",
    simMissing: section?.source === "guide" && section.simMissing,
    rows: investRows(rows),
  };
}

/** Both Builds tabs show audit targets. Older apps still consume ranked gain bars. */
export function talentTargets(
  kit: Pick<Kit, "skills">,
  builds: CharacterIndex,
) {
  const measured = talentImportanceRows(
    builds.talent_importance,
    () => null,
    builds.impact_tiers?.talents,
  );
  if (
    !measured.length &&
    !builds.guide_priority?.talent_priority?.length &&
    !Object.keys(builds.guide_priority?.talent_min ?? {}).length
  )
    return [];
  const targets = talentTargetsFromBuilds(builds);
  return investRows(
    talentOrder(builds).map((slot) => {
      const type = TALENT_SLOT_TO_KIT[slot];
      return {
        ...measured.find((row) => row.slot === slot),
        key: slot,
        name: TALENT_SLOT_LABELS[slot],
        icon: kitSkillIcon(kit, type),
        level: targets[type],
        crown: talentCrown(builds, slot),
      };
    }),
  );
}

/** Only measured talents can be low priority. With no damage guide use kit order. */
export function lowPriorityTalents(
  rows: ReturnType<typeof talentTargets>,
  builds: CharacterIndex,
) {
  if (
    rows.length !== 3 ||
    !rows.some((row) => row.gain != null) ||
    rows.some((row) => row.level !== 1)
  )
    return null;
  const guide = builds.talent_damage_order;
  const ranked = !!guide?.order.length;
  const slots = ranked ? guide.order : (["auto", "skill", "burst"] as const);
  return {
    ranked,
    rows: slots.map((slot, index) => {
      const row = rows.find((r) => r.key === slot)!;
      const tied = guide?.tied?.includes(slot) ?? false;
      return {
        key: slot,
        name: row.name,
        icon: row.icon,
        rank: tied
          ? slots.findIndex((s) => guide?.tied?.includes(s)) + 1
          : index + 1,
        tied,
        conditional: guide?.conditional?.includes(slot),
      };
    }),
  };
}

function levels(builds: CharacterIndex): InvestSection {
  const level = levelPrioritySection(builds);
  const ascension = ascensionPrioritySection(builds);
  const rows: (InvestInput & Extras)[] = [];
  if (level) {
    rows.push({
      key: "level",
      name: "Level 90",
      icon: getUiAssetUrl("UI_ItemIcon_104003"),
      ...(level.source === "sim"
        ? level.row
        : { priority: level.priority, priorityLabel: level.priorityLabel }),
    });
  }
  if (ascension?.source === "sim") {
    rows.push({
      key: "asc",
      name: "Ascension 6",
      step: "Level 80/80 → 80/90",
      icon: getUiAssetUrl("UI_ItemIcon_104104"),
      ...ascension.row,
    });
  }
  return {
    kind: "level",
    title: "Level",
    simMissing: level?.source === "guide" && level.simMissing && !ascension,
    rows: investRows(rows),
  };
}

function constellations(kit: Kit, builds: CharacterIndex): InvestSection {
  const section = constellationPrioritySection(builds);
  const fromGuide = section?.source === "guide";
  // Hiding every sim row must not bring back guide recommendations.
  const rows = (section?.rows ?? []).filter(
    (row) => kit.rarity !== 4 || row.priority !== "negligible",
  );
  return {
    kind: "constellation",
    title: "Constellations",
    subtitle: fromGuide ? undefined : "Team damage",
    simMissing: fromGuide,
    rows: investRows(
      rows.map((row) => ({
        key: `c${row.cons}`,
        step: fromGuide ? `C${row.cons}` : `C${row.cons - 1} → C${row.cons}`,
        ...kitConstellation(kit, row.cons),
        rank: `C${row.cons}`,
        priority: row.priority,
        priorityLabel: row.priorityLabel,
        ...measured(row),
      })),
    ),
  };
}

function signatures(builds: CharacterIndex): InvestSection {
  const section = sigWeaponPrioritySection(builds);
  return {
    kind: "signature",
    title: "Signature weapon",
    simMissing: section?.source === "guide" && section.simMissing,
    rows: investRows(
      (section?.rows ?? []).map((row) => ({
        key: row.key,
        name: row.key,
        weaponKey: row.key,
        priority: row.priority,
        priorityLabel: row.priorityLabel,
        ...measured(row),
      })),
    ),
  };
}

/** Each card measures a different step, so each is ranked and scaled alone. */
export function investSections(
  kit: Kit,
  builds: CharacterIndex,
): InvestSection[] {
  return [talents(kit, builds), ...otherInvestSections(kit, builds)].filter(
    ({ rows }) => rows.length > 0,
  );
}

export function otherInvestSections(
  kit: Kit,
  builds: CharacterIndex,
): InvestSection[] {
  return [
    levels(builds),
    constellations(kit, builds),
    signatures(builds),
  ].filter(({ rows }) => rows.length > 0);
}
