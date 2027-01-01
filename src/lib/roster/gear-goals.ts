/**
 * Build Audit gear tiles: the artifact set, main stats, ER and Favonius CRIT
 * Rate as goals with a current and a wanted value, met or not. Whether a goal
 * is met always comes from the artifact audit, so the tiles can't disagree
 * with the list that flags the character.
 */

import {
  artifactsNegligible,
  mainStatOptions,
  recommendedSets,
  type RecommendedSet,
} from "#lib/characters/character-builds.js";
import {
  artifactSlotLabel,
  type ArtifactAudit,
  type ArtifactStatCheck,
} from "#lib/roster/artifact-audit.js";
import {
  equippedApprovedSets,
  MAIN_OK_MAX_RANK,
  MAIN_SLOTS,
} from "#lib/roster/account-build-grade.js";
import { setTeammate, type Teammate } from "#lib/roster/artifact-guides.js";
import type { CharacterIndex } from "#lib/types/investment.js";
import { translateStatKey } from "#lib/utils.js";

type MainSlot = (typeof MAIN_SLOTS)[number];

type GearGoalBase = {
  label: string;
  /** Null when no artifacts are known: a recommendation, not a check. */
  reached: boolean | null;
  /** Unmet, but only worth a look: it never puts anyone on the list. */
  mild?: true;
};

export type GearGoal = GearGoalBase &
  (
    | {
        /** `mild`: the worn set is usable, but others are recommended more. */
        kind: "set";
        /** Equipped sets that pass: one, two for 2pc + 2pc, or none. */
        equipped: string[];
        /** What passes, most used first. */
        approved: RecommendedSet[];
        /** The equipped set only works with this teammate. */
        needs?: Teammate;
      }
    | {
        kind: "main";
        slot: MainSlot;
        /** Equipped main stat; null for an empty slot. */
        current: string | null;
        /** Main stats that pass, best first. */
        wanted: string[];
      }
    | {
        kind: "stat";
        statKey: string;
        current: number;
        target: number;
        /** The whole character's total, not just what the artifacts give. */
        total?: true;
      }
  );

const mildIf = (mild: boolean) => (mild ? { mild: true as const } : {});

function setGoal(
  builds: CharacterIndex,
  audit: ArtifactAudit | null,
): GearGoal | null {
  const approved = audit?.recommendations?.approved ?? recommendedSets(builds);
  if (approved.length === 0) return null;
  const owned = (key: string) =>
    audit?.pieces.filter((p) => p.piece?.setKey === key).length ?? 0;
  const equipped =
    audit?.recommendations?.equipped ?? equippedApprovedSets(owned, builds);
  const worn = approved.find(
    (set) =>
      set.kind === "single" && equipped.length === 1 && set.key === equipped[0],
  );
  const needs = worn && setTeammate(worn);
  const fallback = !!audit?.set.fallback;
  return {
    kind: "set",
    label: "Set",
    equipped,
    approved,
    ...(needs ? { needs } : {}),
    reached: audit ? audit.set.ok && !fallback : null,
    ...mildIf(fallback),
  };
}

function mainGoals(
  builds: CharacterIndex,
  audit: ArtifactAudit | null,
): GearGoal[] {
  // Artifacts barely matter in checklist mode, so only a guide's main stats
  // show, as notes.
  const modest = artifactsNegligible(builds);
  if (modest && !audit?.recommendations) return [];
  return MAIN_SLOTS.flatMap((slot): GearGoal[] => {
    const wanted =
      audit?.recommendations?.mains[slot] ??
      mainStatOptions(builds, slot, {
        limit: MAIN_OK_MAX_RANK,
        ...audit?.critGear,
      });
    if (wanted.length === 0) return [];
    const piece = audit?.pieces.find((p) => p.slot === slot)?.piece;
    const reached = audit ? !audit.mains.some((m) => m.slot === slot) : null;
    return [
      {
        kind: "main",
        label: artifactSlotLabel(slot),
        slot,
        current: piece?.mainStatKey ?? null,
        wanted,
        reached,
        ...mildIf(modest && reached === false),
      },
    ];
  });
}

function statGoal(
  label: string,
  statKey: string,
  check: ArtifactStatCheck | null | undefined,
  { mild = false, total = false }: { mild?: boolean; total?: boolean } = {},
): GearGoal[] {
  if (!check) return [];
  return [
    {
      kind: "stat",
      label,
      statKey,
      current: statKey === "critRate_" ? check.have : Math.round(check.have),
      target: Math.round(check.target),
      reached: check.ok,
      ...mildIf(mild && !check.ok),
      ...(total ? { total: true as const } : {}),
    },
  ];
}

/** Every gear goal for one character. Without artifacts, what to aim for. */
export function gearGoals(
  builds: CharacterIndex,
  audit: ArtifactAudit | null,
): GearGoal[] {
  const set = setGoal(builds, audit);
  return [
    ...(set ? [set] : []),
    ...mainGoals(builds, audit),
    // Low ER depends on the team, so it is always a note. A guide checks the
    // character's total.
    ...statGoal("ER", "enerRech_", audit?.er, {
      mild: true,
      total: !!audit?.recommendations,
    }),
    ...statGoal("CRIT", "critRate_", audit?.crit, { total: true }),
  ];
}

const SHORT_STAT: Readonly<Record<string, string>> = {
  eleMas: "EM",
  enerRech_: "ER",
  heal_: "Healing",
  physical_dmg_: "Phys DMG",
};

/** Stat name short enough for half a phone's width. */
export function shortStatName(key: string): string {
  return (
    SHORT_STAT[key] ?? translateStatKey(key).replace(/ DMG Bonus$/, " DMG")
  );
}
