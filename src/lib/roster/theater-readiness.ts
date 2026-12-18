/**
 * Imaginarium Theater readiness: which owned characters can join a season's
 * Alternate Cast, and how many more each difficulty needs.
 *
 * Opening Characters are left out. Everyone gets trial versions of them and
 * they start in the Principal Cast, so owning one fills no Alternate Cast slot.
 * Rules and their sources: `scripts/docs/imaginarium-theater.md`.
 */

import type { CharacterOwned } from "#lib/definitions.js";
import type { TheaterDifficulty, TheaterSeason } from "#lib/types/theater.js";

type RosterCharacter = Pick<
  CharacterOwned,
  "game_id" | "element" | "isOwned" | "progress"
>;

export type TheaterDifficultyReadiness<T> = {
  difficulty: number;
  minLevel: number;
  required: number;
  /** Most that can join. A friend's character takes one of these slots. */
  limit: number;
  ready: T[];
  belowLevel: T[];
  /** Owned, but the roster has no level for them. Not counted as ready. */
  levelUnknown: T[];
  /** How many more ready characters are needed; 0 when the cast is full. */
  missing: number;
  /** The part of `missing` that leveling owned characters can't cover. */
  missingUnowned: number;
};

export type TheaterReadiness<T> = {
  /** Owned characters the season allows, whatever their level. */
  eligible: T[];
  difficulties: TheaterDifficultyReadiness<T>[];
};

function difficultyReadiness<T extends RosterCharacter>(
  { difficulty, minLevel, minAlternates, maxAlternates }: TheaterDifficulty,
  eligible: T[],
): TheaterDifficultyReadiness<T> {
  const level = (character: T) => character.progress?.level;
  const ready = eligible.filter((c) => (level(c) ?? 0) >= minLevel);
  return {
    difficulty,
    minLevel,
    required: minAlternates,
    limit: maxAlternates,
    ready,
    belowLevel: eligible.filter((c) => (level(c) ?? minLevel) < minLevel),
    levelUnknown: eligible.filter((c) => level(c) == null),
    missing: Math.max(0, minAlternates - ready.length),
    missingUnowned: Math.max(0, minAlternates - eligible.length),
  };
}

export function theaterReadiness<T extends RosterCharacter>(
  season: TheaterSeason,
  roster: T[],
): TheaterReadiness<T> {
  const elements = new Set(season.elements);
  const guests = new Set(season.guests.map((c) => c.game_id));
  const openers = new Set(season.openers.map((c) => c.game_id));

  const candidates = roster.filter((c) => c.isOwned && !openers.has(c.game_id));
  const eligible = candidates.filter(
    (c) =>
      guests.has(c.game_id) ||
      // Only the Traveler has no element; they can use any the season allows.
      c.element == null ||
      elements.has(c.element),
  );
  return {
    eligible,
    difficulties: season.difficulties.map((difficulty) =>
      difficultyReadiness(difficulty, eligible),
    ),
  };
}
