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
import type { CharacterIndex } from "#lib/types/investment.js";
import type { RosterBuildView } from "#lib/roster/roster-build-card.js";

type Slot = (typeof MAIN_SLOTS)[number];
type Pair = { halves: SetHalves };
export type Teammate = { character: string } | { element: string };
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
        return [
          pick.needs && "element" in pick.needs
            ? { ...pick, needsElement: pick.needs.element }
            : pick,
        ];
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
    needs:
      match?.needs ??
      (match?.needsElement ? { element: match.needsElement } : undefined),
    banned:
      bannedPair ||
      excluded.some((s) => typeof s === "string" && count(s) >= 4),
  };
}
