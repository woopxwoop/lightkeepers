/**
 * The game's own recommended artifacts (`game-builds.json`, written by the
 * pipeline's `extract-recommended-builds.ts`), attached to our sim summaries.
 */
import gameBuilds from "#lib/data/game-builds.json" with { type: "json" };
import type {
  CharacterGameBuild,
  CharacterIndex,
} from "#lib/types/investment.js";

const BUILDS = new Map(
  Object.entries(gameBuilds as unknown as Record<string, CharacterGameBuild>),
);

/** A summary with no sims behind it, for the game's picks or our guides. */
export function emptySummary(key: string): CharacterIndex {
  return {
    key,
    weapons: [],
    sets: [],
    main_stats: { sands: [], goblet: [], circlet: [] },
  };
}

/** Add the game's picks. Without a summary they stand alone, or it stays null. */
export function withGameBuild(
  key: string,
  summary: CharacterIndex,
): CharacterIndex;
export function withGameBuild(
  key: string,
  summary: CharacterIndex | null,
): CharacterIndex | null;
export function withGameBuild(
  key: string,
  summary: CharacterIndex | null,
): CharacterIndex | null {
  const game_build = BUILDS.get(key);
  if (!game_build) return summary;
  return { ...(summary ?? emptySummary(key)), game_build };
}
