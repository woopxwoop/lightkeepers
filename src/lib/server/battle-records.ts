/** Writes `user_battle_records` (ADR-0034), always for one user. */
import { error } from "@sveltejs/kit";
import {
  battleRecordKey,
  ownedForRecord,
  type BattleRecord,
} from "#lib/boards/battle-records.js";
import type { RosterEntry } from "#lib/server/validation/roster.js";
import { loadCharacters } from "#lib/server/characters.js";
import { serverDb } from "#lib/server/supabaseServer.js";
import { assertNoDbError } from "#lib/server/validation/core.js";
import type { Json } from "#lib/types/database.types.js";

/** Years of seasons in every mode. Stops made-up seasons filling the table. */
const MAX_RECORDS = 300;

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

async function ownedGameIds(userId: string): Promise<number[]> {
  const [{ data, error: err }, characters] = await Promise.all([
    serverDb
      .from("user_rosters")
      .select("roster")
      .eq("user_id", userId)
      .maybeSingle(),
    loadCharacters(),
  ]);
  assertNoDbError("battle records: roster", err);
  const roster = (data?.roster ?? []) as unknown as RosterEntry[];
  const owned = new Set(roster.filter((c) => c.isOwned).map((c) => c.name_id));
  return characters.filter((c) => owned.has(c.name_id)).map((c) => c.game_id);
}

/** Save each season, replacing an earlier import of the same one. */
export async function saveBattleRecords(
  userId: string,
  records: BattleRecord[],
  now = Date.now(),
): Promise<void> {
  if (records.length === 0) return;
  const [saved, roster, closes] = await Promise.all([
    serverDb
      .from("user_battle_records")
      .select("server, mode, schedule_id, owned_character_ids")
      .eq("user_id", userId),
    ownedGameIds(userId),
    closeTimes(records),
  ]);
  assertNoDbError("battle records: earlier imports", saved.error);

  const stored = new Map(
    saved.data.map((row) => [
      battleRecordKey({ ...row, scheduleId: String(row.schedule_id) }),
      row.owned_character_ids,
    ]),
  );
  const keys = new Set([...stored.keys(), ...records.map(battleRecordKey)]);
  // Parallel imports can pass the limit slightly; replacing must still work.
  if (keys.size > MAX_RECORDS && keys.size > stored.size) {
    throw error(400, "Too many battle records.");
  }

  const { error: err } = await serverDb.from("user_battle_records").upsert(
    records.map((battle) => ({
      user_id: userId,
      server: battle.server,
      mode: battle.mode,
      schedule_id: Number(battle.scheduleId),
      record: battle.record as unknown as NonNullable<Json>,
      owned_character_ids: ownedForRecord({
        battle,
        roster,
        closes: closes.get(`${battle.mode}:${battle.scheduleId}`) ?? null,
        stored: stored.get(battleRecordKey(battle)) ?? null,
        now,
      }),
      updated_at: new Date(now).toISOString(),
    })),
    { onConflict: "user_id,server,mode,schedule_id" },
  );
  assertNoDbError("battle records: save", err);
}
