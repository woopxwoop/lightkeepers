/** Validator for the optional `achievements` of `POST /api/sync/upload`. */
import { error } from "@sveltejs/kit";
import type { Achievements } from "#lib/server/user-achievements.js";
import { requireIntegerInRange } from "#lib/server/validation/core.js";

/** The game has about 2,000. */
const MAX_ACHIEVEMENTS = 5_000;
const MAX_ID = 1_000_000;
/** The game sends counts and times as unsigned 32-bit numbers. */
const MAX_UINT32 = 0xffff_ffff;

/**
 * Null when the file has none, which must leave the stored ones alone. An
 * upload naming nothing finished is refused: it would clear them.
 */
export function requireAchievements(value: unknown): Achievements | null {
  if (value === undefined) return null;
  const { finished, inProgress } = (value ?? {}) as Record<string, unknown>;
  if (!Array.isArray(finished) || !Array.isArray(inProgress)) {
    throw error(400, "achievements must have finished and inProgress lists.");
  }
  if (finished.length === 0) throw error(400, "No finished achievements.");
  if (finished.length + inProgress.length > MAX_ACHIEVEMENTS) {
    throw error(400, `At most ${MAX_ACHIEVEMENTS} achievements.`);
  }

  const seen = new Set<number>();
  const integer = (row: unknown, key: string, min: number, max: number) =>
    requireIntegerInRange(
      (row as Record<string, unknown> | null)?.[key],
      min,
      max,
      `achievements: invalid ${key}.`,
    );
  const requireId = (row: unknown): number => {
    const id = integer(row, "id", 1, MAX_ID);
    if (seen.has(id)) throw error(400, "achievements: repeated id.");
    seen.add(id);
    return id;
  };
  const byId = (a: { id: number }, b: { id: number }) => a.id - b.id;

  return {
    finished: finished
      .map((row) => {
        const id = requireId(row);
        if (row.finishedAt === undefined) return { id };
        return { id, finishedAt: integer(row, "finishedAt", 1, MAX_UINT32) };
      })
      .sort(byId),
    inProgress: inProgress
      .map((row) => ({
        id: requireId(row),
        progress: integer(row, "progress", 0, MAX_UINT32),
        total: integer(row, "total", 1, MAX_UINT32),
      }))
      .sort(byId),
  };
}
