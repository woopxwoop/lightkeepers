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

export type TheaterEnemy = {
  name: string;
  /** `UI_MonsterIcon_*` */
  icon: string;
};

/** One fight an act can draw. */
export type TheaterStage = {
  /** The game's id, which the companion sends. Missing from older files. */
  id?: number;
  /** The game's title for a boss stage; other stages have none. */
  boss: string | null;
  /** The game calls these "Elite Assault". */
  elite: boolean;
  /** Kinds of enemies, not how many or in which wave. */
  enemies: TheaterEnemy[];
  /** The game's hints, e.g. "Shields have an advantage". */
  hints: string[];
};

export type TheaterAct = {
  act: number;
  enemyLevel: number;
  /** One of these is drawn during the run. Boss acts have only one. */
  stages: TheaterStage[];
};

/** Lunar Mode's optional extra fights. */
export type TheaterArcana = {
  enemyLevel: number;
  stage: TheaterStage;
  /** Constant damage: an element whose bursts hit you, or "HP". */
  hazard: string | null;
};

export type TheaterDifficulty = {
  /** The game's id, one per season. Missing from older files. */
  difficultyId?: number;
  /** 1 = lowest. The game calls 4 Visionary Mode and 5 Lunar Mode. */
  difficulty: number;
  /** Lowest level a character needs to take part. */
  minLevel: number;
  /** Alternate Cast members needed to start, on top of the Opening Characters. */
  minAlternates: number;
  /** Most Alternate Cast members allowed. A friend's character is one of them. */
  maxAlternates: number;
  acts: TheaterAct[];
  /** Empty except in Lunar Mode. */
  arcana: TheaterArcana[];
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
