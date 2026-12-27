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
import type { CharacterIndex } from "#lib/types/investment.js";
import { translateStatKey } from "#lib/utils.js";

type MainSlot = (typeof MAIN_SLOTS)[number];

type GearGoalBase = {
  label: string;
  /** Null when no artifacts are known: a recommendation, not a check. */
  reached: boolean | null;
};

export type GearGoal = GearGoalBase &
  (
    | {
        kind: "set";
        /** Equipped sets that pass: one, two for 2pc + 2pc, or none. */
        equipped: string[];
        /** What passes, most used first. */
        approved: RecommendedSet[];
      }
    | {
        kind: "main";
        slot: MainSlot;
        /** Equipped main stat; null for an empty slot. */
        current: string | null;
        /** Main stats that pass, best first. */
        wanted: string[];
      }
    | { kind: "stat"; statKey: string; current: number; target: number }
  );

function setGoal(
  builds: CharacterIndex,
  audit: ArtifactAudit | null,
): GearGoal | null {
  const approved = audit?.recommendations?.approved ?? recommendedSets(builds);
  if (approved.length === 0) return null;
  const owned = (key: string) =>
    audit?.pieces.filter((p) => p.piece?.setKey === key).length ?? 0;
  return {
    kind: "set",
    label: "Set",
    equipped:
      audit?.recommendations?.equipped ?? equippedApprovedSets(owned, builds),
    approved,
    reached: audit ? audit.set.ok : null,
  };
}

function mainGoals(
  builds: CharacterIndex,
  audit: ArtifactAudit | null,
): GearGoal[] {
  // Artifacts barely matter in checklist mode, so main stats aren't checked.
  if (artifactsNegligible(builds)) return [];
  return MAIN_SLOTS.flatMap((slot): GearGoal[] => {
    const wanted =
      audit?.recommendations?.mains[slot] ??
      mainStatOptions(builds, slot, {
        limit: MAIN_OK_MAX_RANK,
        ...audit?.critGear,
      });
    if (wanted.length === 0) return [];
    const piece = audit?.pieces.find((p) => p.slot === slot)?.piece;
    return [
      {
        kind: "main",
        label: artifactSlotLabel(slot),
        slot,
        current: piece?.mainStatKey ?? null,
        wanted,
        reached: audit ? !audit.mains.some((m) => m.slot === slot) : null,
      },
    ];
  });
}

function statGoal(
  label: string,
  statKey: string,
  check: ArtifactStatCheck | null | undefined,
): GearGoal[] {
  if (!check) return [];
  return [
    {
      kind: "stat",
      label,
      statKey,
      current: Math.round(check.have),
      target: Math.round(check.target),
      reached: check.ok,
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
    ...statGoal("ER", "enerRech_", audit?.er),
    ...statGoal("CRIT", "critRate_", audit?.crit),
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
