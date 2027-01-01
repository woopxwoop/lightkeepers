import {
  fillHalves,
  isSameSet,
  isWellBehind,
  mainStatOptions,
  MAIN_STAT_SLOTS,
  mainStatPicks,
  marksGamePicks,
  onlyFavonius,
  recommendedSets,
  substatOptions,
  withStanding,
  type RecommendedSet,
  type RecommendedSubstat,
  type SetHalves,
} from "#lib/characters/character-builds.js";
import {
  MAIN_OK_MAX_RANK,
  type MAIN_SLOTS,
} from "#lib/roster/account-build-grade.js";
import type { Reaction } from "#lib/characters/reactions.js";
import { isArtifactSubstatKey } from "#lib/equipment/build-stats.js";
import type { CharacterIndex } from "#lib/types/investment.js";
import type { RosterBuildView } from "#lib/roster/roster-build-card.js";

type Slot = (typeof MAIN_SLOTS)[number];
type Pair = { halves: SetHalves };
export type Teammate =
  { character: string } | { element: string } | { reaction: Reaction };
type GuideSet = (Pair | { key: string; count: number }) & {
  needs?: Teammate;
  /** Passes, but shown as less recommended. */
  fallback?: true;
};
export type GuideBuild = Record<Slot, string[]> & {
  /** Set on every build of a character with several (ADR-0051). */
  id?: string;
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

const uniqueSets = <T extends RecommendedSet>(sets: readonly T[]) =>
  sets.filter((s, i) => sets.findIndex((o) => isSameSet(s, o)) === i);

function guideSet(set: GuideSet): RecommendedSet & GuideSet {
  return "key" in set ? { ...set, kind: "single" } : { ...set, kind: "pair" };
}

/** Every combination of the narrow pair is also in the wide one. */
function coversPair(wide: RecommendedSet, narrow: RecommendedSet): boolean {
  if (wide.kind !== "pair" || narrow.kind !== "pair") return false;
  const [a, b] = wide.halves;
  const [c, d] = narrow.halves;
  const within = (part: string[], all: string[]) =>
    part.every((key) => all.includes(key));
  return (within(c, a) && within(d, b)) || (within(c, b) && within(d, a));
}

/**
 * The Builds tab's sets: recommended ones with the guide's added and labelled.
 * With sims, the existing list stays as it is and comes first. Without, the
 * guide's order leads. Less recommended sets are always last, with the guide's
 * sets that our sims put well behind. They stay when they or the sims' best set
 * need a teammate: outside that team the comparison doesn't apply. A listed
 * 2pc + 2pc that the guide only widens becomes the guide's, so the same icons
 * never show twice.
 */
export function setPicks(
  builds: CharacterIndex,
  guide: ArtifactGuide | undefined,
): RecommendedSet[] {
  const listed = recommendedSets(builds);
  const picks = (guide?.builds ?? []).flatMap(({ sets }) => sets.map(guideSet));
  const add = (from: typeof picks) =>
    from.map(
      ({ needs: _, ...pick }): RecommendedSet =>
        listed.find((set) => isSameSet(set, pick)) ?? {
          ...withStanding(pick, builds),
          ...(pick.fallback ? { fallback: true } : {}),
        },
    );
  const good = add(picks.filter((pick) => !pick.fallback));
  const usable = add(picks.filter((pick) => pick.fallback));
  const widened = listed.map(
    (set) => good.find((pick) => coversPair(pick, set)) ?? set,
  );
  const best = marksGamePicks(builds)
    ? [...widened, ...good]
    : [...good, ...widened];
  // Ranked sets come best first.
  const simBest = labelTeammateSets(listed, guide).find((set) => set.standing);
  const comparable = !simBest || !setTeammate(simBest);
  const sets = labelTeammateSets(uniqueSets([...best, ...usable]), guide).map(
    (set): RecommendedSet =>
      comparable &&
      isWellBehind(set) &&
      !setTeammate(set) &&
      !widened.some((kept) => isSameSet(kept, set))
        ? { ...set, fallback: true }
        : set,
  );
  return [
    ...sets.filter((set) => !set.fallback),
    ...sets.filter((set) => set.fallback),
  ];
}

const guideStats = (
  guide: ArtifactGuide | undefined,
  stats: (build: GuideBuild) => string[],
) => [...new Set((guide?.builds ?? []).flatMap(stats))];

/** `fromGuide` marks a guide stat added after the sims' own. */
export type MainPick = ReturnType<typeof mainStatPicks>[number] & {
  fromGuide?: true;
  favonius?: true;
};
type SubstatPick = RecommendedSubstat & {
  fromGuide?: true;
  favonius?: true;
};

/**
 * Our sims wear this circlet, and not only for a Favonius weapon. The example
 * builds are a sample (the pipeline keeps five), so this can miss a team.
 */
function wornWithoutFavonius(builds: CharacterIndex, key: string): boolean {
  const simmed =
    builds.main_stats?.circlet?.some((row) => row.key === key) ||
    builds.build_examples?.some((ex) => ex.main_stats?.circlet === key);
  return !!simmed && !onlyFavonius(builds);
}

/**
 * The guide wants CRIT Rate only for a Favonius weapon, and none of our example
 * builds disagrees. A hidden sim stat has no say.
 */
function favoniusOnly(
  builds: CharacterIndex,
  used: readonly GuideBuild[],
  { key }: MainPick,
  hidden: readonly string[],
): boolean {
  return (
    used.some((b) => b.on_favonius?.circlet.includes(key)) &&
    !used.some((b) => b.circlet.includes(key)) &&
    (hidden.includes(key) || !wornWithoutFavonius(builds, key))
  );
}

/**
 * Sim stats the guide's first build, the character's main role, excludes and
 * none of its other builds want. None where that build names no stat to show
 * instead.
 */
function hiddenMains(
  builds: CharacterIndex,
  guide: ArtifactGuide | undefined,
  slot: Slot,
): string[] {
  const main = guide?.builds[0];
  if (!guide || !main?.[slot].length) return [];
  const avoided = avoidedStats(main, slot, false);
  const wanted = guide.builds.flatMap((build) => [
    ...build[slot],
    ...(slot === "circlet" && onlyFavonius(builds)
      ? (build.on_favonius?.circlet ?? [])
      : []),
  ]);
  return mainStatPicks(builds, slot)
    .filter(({ inGame }) => !inGame)
    .map(({ key }) => key)
    .filter((key) => avoided.has(key) && !wanted.includes(key));
}

/**
 * The Builds tab's main stats. The sims' and the game's keep their order, less
 * the {@link hiddenMains}. Then come those the guide's first build has on top.
 * Its other builds are for other teams, so they would only make the list
 * longer. Where nothing else lists any, every build's show.
 */
export function mainPicks(
  builds: CharacterIndex,
  guide: ArtifactGuide | undefined,
  slot: Slot,
): MainPick[] {
  const listed = mainStatPicks(builds, slot);
  const hidden = hiddenMains(builds, guide, slot);
  const kept = listed.filter(({ key }) => !hidden.includes(key));
  const fromGuide = listed.length > 0;
  const used = guide?.builds.slice(0, fromGuide ? 1 : undefined) ?? [];
  const wanted = [
    ...new Set([
      ...used.flatMap((build) => build[slot]),
      ...(slot === "circlet"
        ? used.flatMap((build) => build.on_favonius?.circlet ?? [])
        : []),
    ]),
  ];
  const added = wanted
    .filter((key) => !kept.some((pick) => pick.key === key))
    .map((key): MainPick => ({
      key,
      inGame: false,
      ...(fromGuide ? { fromGuide } : {}),
    }));
  return [...kept, ...added].map((pick) =>
    slot === "circlet" && favoniusOnly(builds, used, pick, hidden)
      ? { ...pick, favonius: true }
      : pick,
  );
}

/**
 * Substats the guide's first build excludes and none of its other builds want.
 * None where that build names no must to show instead.
 */
function excludedSubstats(guide: ArtifactGuide | undefined): string[] {
  const main = guide?.builds[0];
  if (!guide || !main?.must.length) return [];
  const wanted = guide.builds.flatMap(({ must, nice }) => [...must, ...nice]);
  return [...avoidedStats(main, "substats", false)].filter(
    (key) => !wanted.includes(key),
  );
}

/**
 * The Builds tab's substats: ours and the game's, less the
 * {@link excludedSubstats}, then those the guide's first build calls a must.
 * Where nothing else lists any, all of the guide's show. CRIT Rate that the
 * guide wants only for a Favonius weapon stays, says so and goes last.
 */
export function substatPicks(
  builds: CharacterIndex,
  guide: ArtifactGuide | undefined,
): SubstatPick[] {
  const mains = MAIN_STAT_SLOTS.map((slot) => {
    const shown = mainPicks(builds, guide, slot.key).map(({ key }) => key);
    const hidden = hiddenMains(builds, guide, slot.key);
    return {
      label: slot.label,
      shown,
      gone: hidden.filter((key) => !shown.includes(key)),
    };
  });
  // The main stats above decide which are "Also a main on", guide ones too.
  const tagged = <T extends { key: string }>(row: T) => {
    const mainSlots = mains
      .filter(({ shown }) => shown.includes(row.key))
      .map(({ label }) => label);
    return { ...row, mainSlots, matchesMain: mainSlots.length > 0 };
  };
  const guideRow = (key: string): SubstatPick =>
    tagged({ key, mean: 0, isDelta: false, source: "guide", teams: 0 });
  const listed = substatOptions(builds);
  const used = guide?.builds.slice(0, listed.length > 0 ? 1 : undefined) ?? [];
  const excluded = excludedSubstats(guide);
  const wantedOnFavonius = (key: string) =>
    used.some((build) => build.on_favonius?.must.includes(key));
  const favoniusLast = (rows: SubstatPick[]) => {
    const only = ({ key }: SubstatPick) =>
      wantedOnFavonius(key) &&
      !used.some(({ must, nice }) => [...must, ...nice].includes(key)) &&
      (excluded.includes(key) || !wornWithoutFavonius(builds, key));
    return [
      ...rows.filter((row) => !only(row)),
      ...rows.filter(only).map((row) => ({ ...row, favonius: true as const })),
    ];
  };
  if (listed.length > 0) {
    if (!guide) return listed;
    const kept = withoutHiddenMains(listed, mains)
      .filter(({ key }) => !excluded.includes(key) || wantedOnFavonius(key))
      .map(tagged);
    const { must = [], on_favonius } = guide.builds[0] ?? {};
    // With no sims to show who wears Favonius, its CRIT Rate is added as well.
    const gameOnly = listed.every(({ source }) => source === "game");
    const added = [
      ...new Set([...must, ...((gameOnly && on_favonius?.must) || [])]),
    ]
      .filter(isArtifactSubstatKey)
      .filter((key) => !kept.some((row) => row.key === key))
      .map((key) => ({ ...guideRow(key), fromGuide: true as const }));
    return favoniusLast([...kept, ...added]);
  }
  const all = guideStats(guide, (build) => build.must)
    .concat(
      guideStats(guide, (build) => build.nice),
      guideStats(guide, (build) => build.on_favonius?.must ?? []),
    )
    .filter((key, i, all) => all.indexOf(key) === i)
    .filter(isArtifactSubstatKey)
    .map(guideRow);
  return favoniusLast(all);
}

/** A substat goes when being a main stat we now hide was all that listed it. */
function withoutHiddenMains(
  rows: RecommendedSubstat[],
  mains: { label: string; gone: string[] }[],
): RecommendedSubstat[] {
  const isGone = (key: string, slot: string) =>
    mains.some(({ label, gone }) => label === slot && gone.includes(key));
  return rows.filter(
    ({ key, source, mainSlots }) =>
      source !== "main" || !mainSlots.every((slot) => isGone(key, slot)),
  );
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
  const guideSets = build.sets.map(guideSet);
  const picks: (RecommendedSet & { needs?: Teammate })[] = [
    ...guideSets.filter((s) => !s.fallback),
    ...recommendedSets(summary),
    ...guideSets.filter((s) => s.fallback),
  ];
  const bannedPairs = excluded.filter((s): s is Pair => typeof s !== "string");
  const allowed = uniqueSets(
    picks.flatMap((pick): typeof picks => {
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
    }),
  );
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
