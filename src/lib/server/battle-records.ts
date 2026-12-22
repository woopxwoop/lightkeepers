/** Imports battle records (ADR-0034): looks up what the write needs. */
import type { BattleRecord } from "#lib/boards/battle-records.js";
import { writeBattleRecords } from "#lib/server/battle-records-store.js";
import { loadCharacters } from "#lib/server/characters.js";
import { getPool } from "#lib/server/pool.js";
import { serverDb } from "#lib/server/supabaseServer.js";
import { assertNoDbError } from "#lib/server/validation/core.js";

/** When each of the given Abyss and Stygian seasons closes, by `mode:scheduleId`. */
async function closeTimes(
  records: { mode: string; scheduleId: string }[],
): Promise<Map<string, string>> {
  const ids = (mode: string) =>
    records.filter((r) => r.mode === mode).map((r) => Number(r.scheduleId));
  const [abyss, stygian] = await Promise.all([
    serverDb
      .from("lunaris_abyss_versions")
      .select("schedule_id, close_time")
      .in("schedule_id", ids("abyss")),
    serverDb
      .from("lunaris_stygian_versions")
      .select("schedule_id, close_time")
      .in("schedule_id", ids("stygian")),
  ]);
  assertNoDbError("battle records: Abyss seasons", abyss.error);
  assertNoDbError("battle records: Stygian seasons", stygian.error);

  const closes = new Map<string, string>();
  for (const [mode, rows] of [
    ["abyss", abyss.data],
    ["stygian", stygian.data],
  ] as const) {
    for (const row of rows) {
      closes.set(`${mode}:${row.schedule_id}`, row.close_time);
    }
  }
  return closes;
}

/** Save each season, replacing an earlier import of the same one. */
export async function saveBattleRecords(
  userId: string,
  records: BattleRecord[],
): Promise<void> {
  const [closes, characters] = await Promise.all([
    closeTimes(records),
    loadCharacters(),
  ]);
  const gameIds = new Map(characters.map((c) => [c.name_id, c.game_id]));
  await writeBattleRecords(getPool(), { userId, records, closes, gameIds });
}
