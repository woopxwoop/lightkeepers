/**
 * Imaginarium Theater readiness: which owned characters can join a season's
 * Alternate Cast, and how many more each difficulty needs.
 *
 * Opening Characters are left out. Everyone gets trial versions of them and
 * they start in the Principal Cast, so owning one fills no Alternate Cast slot.
 * A character whose level isn't set is assumed to be leveled.
 * A friend's character can fill one slot. That's optional, so it's never counted.
 * Rules and their sources: `scripts/docs/imaginarium-theater.md`.
 */

import type { CharacterOwned } from "#lib/definitions.js";
import { levelsKnownIn } from "#lib/roster/roster-progress.js";
import type { TheaterDifficulty, TheaterSeason } from "#lib/types/theater.js";

type RosterCharacter = Pick<
  CharacterOwned,
  "game_id" | "element" | "isOwned" | "progress"
>;

export type TheaterDifficultyReadiness<T> = {
  difficulty: number;
  minLevel: number;
  /** Fewest and most characters of your own, on top of the Opening Characters. */
  required: number;
  limit: number;
  ready: T[];
  belowLevel: T[];
  /** The part of `ready` the roster has no level for. */
  levelUnknown: T[];
  /** How many more you need. A friend's character could be one of them. */
  missing: number;
  /** One short, so borrowing a friend's character is enough to enter. */
  friendFills: boolean;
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
  hasLevel: (character: T) => boolean,
): TheaterDifficultyReadiness<T> {
  const isReady = (character: T) =>
    !hasLevel(character) || character.progress!.level >= minLevel;
  const ready = eligible.filter(isReady);
  const missing = Math.max(0, minAlternates - ready.length);
  return {
    difficulty,
    minLevel,
    required: minAlternates,
    limit: maxAlternates,
    ready,
    belowLevel: eligible.filter((c) => !isReady(c)),
    levelUnknown: eligible.filter((c) => !hasLevel(c)),
    missing,
    friendFills: missing === 1,
    missingUnowned: Math.max(0, minAlternates - eligible.length),
  };
}

export function theaterReadiness<T extends RosterCharacter>(
  season: TheaterSeason,
  roster: T[],
): TheaterReadiness<T> {
  const levelsKnown = levelsKnownIn(roster);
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
      difficultyReadiness(difficulty, eligible, (c) => levelsKnown(c.progress)),
    ),
  };
}
