/**
 * `user_achievements`: a player's in-game achievements, one row per user. Only
 * the companion upload writes them (ADR-0028), so there is no revision to
 * check: the newest capture replaces the row.
 *
 * No `$env` imports: `user-achievements-table.ts` binds it to `serverDb`,
 * tests pass a fake table.
 */

import { isDeepStrictEqual } from "node:util";

/** Both lists are in order of id, and an id is in only one of them. */
export type Achievements = {
  /** `finishedAt` is Unix seconds, missing when the game sent no date. */
  finished: { id: number; finishedAt?: number }[];
  inProgress: { id: number; progress: number; total: number }[];
};

type Result<T> = PromiseLike<{ data: T; error: unknown }>;

/**
 * The PostgREST builder methods this module uses. `user_achievements` is not
 * in the generated types until the owner runs `pnpm update-types`.
 */
export type AchievementsDb = {
  from(table: "user_achievements"): {
    select(columns: string): {
      eq(
        column: string,
        value: string,
      ): { maybeSingle(): Result<{ achievements?: unknown } | null> };
    };
    upsert(
      row: Record<string, unknown>,
      opts: { onConflict: string },
    ): Result<unknown>;
  };
};

export function achievementsTable(
  db: AchievementsDb,
  now: () => number = Date.now,
) {
  return {
    /**
     * Replace the user's achievements. Null means the capture had none to
     * send, so the stored ones stay.
     */
    async save(
      userId: string,
      achievements: Achievements | null,
    ): Promise<{ changed: boolean; error: unknown }> {
      if (!achievements) return { changed: false, error: null };
      const { data, error } = await db
        .from("user_achievements")
        .select("achievements")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) return { changed: false, error };
      if (isDeepStrictEqual(data?.achievements, achievements)) {
        return { changed: false, error: null };
      }
      const saved = await db.from("user_achievements").upsert(
        {
          user_id: userId,
          achievements,
          updated_at: new Date(now()).toISOString(),
        },
        { onConflict: "user_id" },
      );
      return { changed: !saved.error, error: saved.error };
    },
  };
}
