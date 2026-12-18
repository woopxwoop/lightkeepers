/**
 * Imaginarium Theater season, as written by the pipeline's
 * `scripts/data/extract-theater-seasons.ts` from the game's RoleCombat* tables.
 * Rules and their sources: `scripts/docs/imaginarium-theater.md`.
 */

/** A character a season names. Same ids as the `characters` table. */
export type TheaterCharacter = {
  game_id: number;
  name_id: string;
  name: string;
  /** Null for the Traveler, whose element depends on resonance. */
  element: string | null;
};

export type TheaterBoss = {
  name: string;
  /** `UI_MonsterIcon_*`; null when the act's title matches no single enemy. */
  icon: string | null;
};

export type TheaterAct = {
  act: number;
  enemyLevel: number;
  /** Set on boss acts. Other acts draw from several enemy groups. */
  boss: TheaterBoss | null;
};

export type TheaterDifficulty = {
  /** 1 = lowest. The game calls 4 Visionary Mode and 5 Lunar Mode. */
  difficulty: number;
  /** Lowest level a character needs to take part. */
  minLevel: number;
  /** Alternate Cast members needed to start, on top of the Opening Characters. */
  minAlternates: number;
  /** Most Alternate Cast members allowed. A friend's character takes one slot. */
  maxAlternates: number;
  acts: TheaterAct[];
};

export type TheaterSeason = {
  seasonId: number;
  /** `YYYY-MM-DD HH:MM:SS` in the game server's local time. */
  beginTime: string;
  endTime: string;
  /** Display names ("Pyro", "Hydro", …). */
  elements: string[];
  /** Trial versions are provided to everyone. */
  openers: TheaterCharacter[];
  /** Special Guest Stars: usable if owned, whatever their element. */
  guests: TheaterCharacter[];
  /** Lowest first. */
  difficulties: TheaterDifficulty[];
};
