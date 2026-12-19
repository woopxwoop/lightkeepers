/**
 * What the Imaginarium Theater page shows: which seasons, who fills the cast,
 * and short labels for the game's stage hints.
 */

import { ELEMENT_COLORS } from "#lib/characters/element-colors.js";
import type {
  TheaterDifficultyReadiness,
  TheaterReadiness,
} from "#lib/roster/theater-readiness.js";
import { BORROWED } from "#lib/roster/theater-readiness.js";
import type { CharacterOwned } from "#lib/definitions.js";
import type { TheaterEnemy, TheaterSeason } from "#lib/types/theater.js";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** America, Europe, Asia. Game servers keep these all year. */
const SERVER_UTC_OFFSETS = [-5, 1, 8];

/**
 * The game server closest to a UTC offset in hours. We don't know which server
 * an account is on, and season dates are in its time, not the player's.
 */
export function nearestServerOffset(utcOffset: number): number {
  return SERVER_UTC_OFFSETS.toSorted(
    (a, b) => Math.abs(a - utcOffset) - Math.abs(b - utcOffset),
  )[0]!;
}

const utcTime = (stamp: string) => new Date(`${stamp.replace(" ", "T")}Z`);

export type SeasonPick = {
  when: "now" | "next";
  season: TheaterSeason;
  month: string;
  /** "14 days left" / "Starts in 14 days" */
  countdown: string;
};

/** The running season, then the next one, if the game files have it yet. */
export function seasonPicks(
  seasons: TheaterSeason[],
  now: Date,
  utcOffset = -now.getTimezoneOffset() / 60,
): SeasonPick[] {
  const server = nearestServerOffset(utcOffset);
  const at = (stamp: string) => utcTime(stamp).getTime() - server * HOUR_MS;
  const time = now.getTime();
  const byStart = seasons.toSorted((a, b) =>
    a.beginTime.localeCompare(b.beginTime),
  );
  const running = byStart.find(
    (s) => at(s.beginTime) <= time && time < at(s.endTime),
  );
  const next = byStart.find((s) => at(s.beginTime) > time);

  const days = (stamp: string) => {
    const count = Math.ceil((at(stamp) - time) / DAY_MS);
    return count === 1 ? "1 day" : `${count} days`;
  };
  const pick = (
    when: SeasonPick["when"],
    season: TheaterSeason,
    countdown: string,
  ): SeasonPick => ({
    when,
    season,
    countdown,
    month: utcTime(season.beginTime).toLocaleDateString("en-US", {
      month: "long",
      timeZone: "UTC",
    }),
  });
  return [
    ...(running ? [pick("now", running, `${days(running.endTime)} left`)] : []),
    ...(next ? [pick("next", next, `Starts in ${days(next.beginTime)}`)] : []),
  ];
}

// ─── Difficulties ────────────────────────────────────────────────────────────

export const DIFFICULTY_NAMES = [
  "Easy",
  "Normal",
  "Hard",
  "Visionary",
  "Lunar",
] as const;

export const difficultyName = (difficulty: number) =>
  DIFFICULTY_NAMES[difficulty - 1] ?? `Difficulty ${difficulty}`;

/** Cast numbers the way the game counts them: Opening Characters included. */
export type CastCount = {
  /** Trials, your ready ones and one from a friend, up to the maximum. */
  have: number;
  /** How many of your own ready characters fit in that. */
  yours: number;
  needed: number;
  limit: number;
  /** How many more of your own you need. */
  missing: number;
};

export function castCount(
  season: TheaterSeason,
  difficulty: TheaterDifficultyReadiness<unknown>,
): CastCount {
  const trials = season.openers.length;
  const yours = Math.min(difficulty.ready.length, difficulty.limit - BORROWED);
  return {
    have: trials + yours + BORROWED,
    yours,
    needed: trials + difficulty.required,
    limit: trials + difficulty.limit,
    missing: difficulty.missing,
  };
}

/**
 * The hardest difficulty the roster can enter, else the easiest. Without any
 * levels to go by, the hardest there is.
 */
export function defaultDifficulty(
  readiness: TheaterReadiness<unknown>,
): number {
  const all = readiness.difficulties;
  if (all.every((d) => d.ready.length + d.belowLevel.length === 0)) {
    return all.at(-1)!.difficulty;
  }
  return (all.findLast((d) => d.missing === 0) ?? all[0]!).difficulty;
}

type Leveled = Pick<CharacterOwned, "progress">;

export const levelOf = (character: Leveled) => character.progress?.level ?? 0;

/** The cheapest way into a difficulty the roster can't enter yet. */
export type EntrySteps<T> = {
  /** How many to level, and who: everyone as close as the last one needed. */
  levelCount: number;
  levelOptions: T[];
  /** New characters needed once every owned one is leveled. */
  newCharacters: number;
  /** Hardest lower difficulty that only takes levels, if this one takes more. */
  easier: { difficulty: number; levels: number } | null;
};

export function entrySteps<T extends Leveled>(
  { difficulties }: TheaterReadiness<T>,
  difficulty: number,
): EntrySteps<T> {
  const target = difficulties.find((d) => d.difficulty === difficulty)!;
  const closest = target.belowLevel.toSorted((a, b) => levelOf(b) - levelOf(a));
  const levelCount = Math.min(target.missing, closest.length);
  const last = closest[levelCount - 1];
  const easier =
    target.missingUnowned > 0
      ? difficulties.findLast(
          (d) =>
            d.difficulty < difficulty &&
            d.missing > 0 &&
            d.missing <= d.belowLevel.length,
        )
      : undefined;
  return {
    levelCount,
    levelOptions: last
      ? closest.filter((c) => levelOf(c) >= levelOf(last))
      : [],
    newCharacters: target.missingUnowned,
    easier: easier
      ? { difficulty: easier.difficulty, levels: easier.missing }
      : null,
  };
}

// ─── Stages ──────────────────────────────────────────────────────────────────

export type StageHint =
  | { kind: "element"; element: string }
  | { kind: "good" | "hazard"; label: string };

const HINT_LABELS: Record<string, string> = {
  "Characters who heal have an advantage": "Healers",
  "Enemies Are Easily Grouped": "Grouping",
  "Focus fire on a single enemy": "Single target",
  "Being in the Nightsoul's Blessing state gives an advantage":
    "Nightsoul's Blessing",
  "High-frequency elemental attacks have an advantage": "Fast element hits",
  "Rapid movement has an advantage": "Mobility",
  "Multi Elemental DMG has an advantage": "Several elements",
};

const HAZARD_LABELS: Record<string, string> = {
  "Environmental hazards present": "Hazards",
  "Powerful foes present": "Strong enemies",
  "Elemental Advantage Period Change": "Changing element",
};

/** Short label for one of the game's hints. */
export function stageHint(text: string): StageHint {
  const element = /^(\w+) characters have an advantage$/.exec(text)?.[1];
  if (element && element in ELEMENT_COLORS) {
    return { kind: "element", element };
  }
  const hazard =
    HAZARD_LABELS[text] ??
    /^Periodic (\w+ (?:Requirement|Immunity))$/.exec(text)?.[1]?.toLowerCase();
  if (hazard) {
    return {
      kind: "hazard",
      label: hazard[0]!.toUpperCase() + hazard.slice(1),
    };
  }
  const label =
    HINT_LABELS[text] ??
    text
      .replace(/(-aligned attacks)? (have|has) an advantage$/, "")
      .replace(/ advantage$/i, "");
  return { kind: "good", label };
}

/** One entry per icon; enemies that share one are named together. */
export function enemyIcons(enemies: TheaterEnemy[]): TheaterEnemy[] {
  const names = new Map<string, Set<string>>();
  for (const { icon, name } of enemies) {
    names.set(icon, (names.get(icon) ?? new Set()).add(name));
  }
  return [...names].map(([icon, set]) => ({ icon, name: [...set].join(", ") }));
}
