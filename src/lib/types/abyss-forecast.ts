import type { AbyssEnemies, AbyssTeam } from "#lib/definitions.js";

/**
 * Predicted teams for an Abyss with no usage data yet (ADR-0024, Proposed).
 * Written by the pipeline's `data/forecast-abyss.ts`.
 */
export type AbyssForecast = {
  /** Newest version with real data when this was written; a newer one retires it. */
  afterVersion: number;
  closeTime: string;
  /** Includes the blessing name and opening time. */
  enemies: AbyssEnemies;
  /** Rates are relative scores in `AbyssTeam` shape, not measured usage. */
  teams: AbyssTeam[];
};
