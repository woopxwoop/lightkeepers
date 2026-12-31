import {
  fillHalves,
  isSameSet,
  mainStatOptions,
  recommendedSets,
  type RecommendedSet,
  type SetHalves,
} from "#lib/characters/character-builds.js";
import {
  MAIN_OK_MAX_RANK,
  type MAIN_SLOTS,
} from "#lib/roster/account-build-grade.js";
import type { Reaction } from "#lib/characters/reactions.js";
import type { CharacterIndex } from "#lib/types/investment.js";
import type { RosterBuildView } from "#lib/roster/roster-build-card.js";

type Slot = (typeof MAIN_SLOTS)[number];
type Pair = { halves: SetHalves };
export type Teammate =
  { character: string } | { element: string } | { reaction: Reaction };
type GuideSet = (Pair | { key: string; count: number }) & { needs?: Teammate };
export type GuideBuild = Record<Slot, string[]> & {
  name: string;
  sets: GuideSet[];
  must: string[];
  nice: string[];
  on_favonius?: { circlet: string[]; must: string[] };
  er: { note_below: number | null; count_until: number } | null;
  avoid: ({ why: string; source: string } & (
    | { part: "sets"; keys: (string | Pair)[] }
    | { part: Slot | "substats"; keys: string[] }
  ))[];
};
export type ArtifactGuide = { sources: string[]; builds: GuideBuild[] };

function needsFields(needs: Teammate) {
  if ("element" in needs) return { needsElement: needs.element };
  if ("reaction" in needs) return { needsReaction: needs.reaction };
  return { needsCharacter: needs.character };
}

/** The teammate or team reaction a set only works with, if any. */
export function setTeammate(
  set: Pick<
    RecommendedSet,
    "needsElement" | "needsReaction" | "needsCharacter"
  >,
): Teammate | undefined {
  if (set.needsCharacter) return { character: set.needsCharacter };
  if (set.needsReaction) return { reaction: set.needsReaction };
  if (set.needsElement) return { element: set.needsElement };
  return undefined;
}

/** Same label, same id: for grouping sets under one heading. */
export function teammateId(needs: Teammate): string {
  if ("element" in needs) return needs.element;
  if ("reaction" in needs) return needs.reaction;
  return needs.character;
}

/**
 * Label the sets a guide only approves with a teammate. A set that any of the
 * guide's builds takes in every team stays unlabelled. Never adds, drops or
 * reorders a set.
 */
export function labelTeammateSets(
  sets: readonly RecommendedSet[],
  guide: ArtifactGuide | undefined,
): RecommendedSet[] {
  const picks = guide?.builds.flatMap((build) => build.sets) ?? [];
  return sets.map((set) => {
    if (set.kind !== "single" || setTeammate(set)) return set;
    const same = picks.filter(
      (pick) =>
        "key" in pick && pick.key === set.key && pick.count === set.count,
    );
    const needs = same[0]?.needs;
    return needs && same.every((pick) => pick.needs)
      ? { ...set, ...needsFields(needs) }
      : set;
  });
}

export function avoidedStats(
  build: GuideBuild,
  part: Slot | "substats",
  fav: boolean,
) {
  const keys = new Set<string>();
  for (const rule of build.avoid) {
    if (rule.part === "sets" || rule.part !== part) continue;
    for (const key of rule.keys) if (!fav || key !== "critRate_") keys.add(key);
  }
  return keys;
}

export function guidedMains(
  summary: CharacterIndex,
  build: GuideBuild,
  slot: Slot,
  fav: boolean,
) {
  const avoid = avoidedStats(build, slot, fav);
  return [
    ...new Set([
      ...build[slot],
      ...(fav && slot === "circlet" ? (build.on_favonius?.circlet ?? []) : []),
      ...mainStatOptions(summary, slot, {
        limit: MAIN_OK_MAX_RANK,
        onFavonius: fav,
        onCritRateSet: false,
      }),
    ]),
  ].filter((k) => !avoid.has(k));
}

export function guidedSets(
  summary: CharacterIndex,
  build: GuideBuild,
  view: RosterBuildView,
) {
  const count = (key: string) =>
    view.setCounts.find((s) => s.setKey === key)?.count ?? 0;
  const wearsPair = (pair: Pair) =>
    !!fillHalves(pair.halves, (key) => count(key) >= 2);
  const excluded = build.avoid.flatMap((rule) =>
    rule.part === "sets" ? rule.keys : [],
  );
  const picks: (RecommendedSet & { needs?: Teammate })[] = [
    ...build.sets.map((s) =>
      "key" in s
        ? { ...s, kind: "single" as const }
        : { ...s, kind: "pair" as const },
    ),
    ...recommendedSets(summary),
  ];
  const bannedPairs = excluded.filter((s): s is Pair => typeof s !== "string");
  const allowed = picks
    .flatMap((pick): typeof picks => {
      if (pick.kind === "single") {
        if (excluded.includes(pick.key)) return [];
        return [pick.needs ? { ...pick, ...needsFields(pick.needs) } : pick];
      }
      // Keep the other combinations when a sim group contains a banned pair.
      const [left, right] = pick.halves;
      const remaining = left.map((a) =>
        right.filter(
          (b) =>
            b !== a &&
            !bannedPairs.some((pair) =>
              fillHalves(pair.halves, (k) => k === a || k === b),
            ),
        ),
      );
      if (
        remaining.every(
          (keys, i) =>
            keys.length === right.filter((k) => k !== left[i]).length,
        )
      )
        return [pick];
      return remaining.flatMap((keys, i) =>
        keys.length
          ? [{ ...pick, halves: [[left[i]!], keys] as SetHalves }]
          : [],
      );
    })
    .filter((s, i, all) => all.findIndex((other) => isSameSet(s, other)) === i);
  // Exclude the particular pair even if a broader sim group also fits.
  const bannedPair = excluded.some(
    (s) => typeof s !== "string" && wearsPair(s),
  );
  const match = allowed.find((s) =>
    s.kind === "single" ? count(s.key) >= s.count : !bannedPair && wearsPair(s),
  );
  return {
    top: allowed[0],
    approved: allowed,
    equipped:
      match?.kind === "pair"
        ? (fillHalves(match.halves, (key) => count(key) >= 2) ?? [])
        : match
          ? [match.key]
          : [],
    match,
    needs: match && setTeammate(match),
    banned:
      bannedPair ||
      excluded.some((s) => typeof s === "string" && count(s) >= 4),
  };
}
