/**
 * Writes `user_battle_records` (ADR-0034), always for one user.
 *
 * No `$env` imports: `battle-records.ts` passes the real pool, tests a fake.
 */
import { error } from "@sveltejs/kit";
import {
  battleRecordKey,
  ownedForRecord,
  type BattleRecord,
} from "#lib/boards/battle-records.js";
import { inTransaction } from "#lib/server/transaction.js";
import type { RosterEntry } from "#lib/server/validation/roster.js";

/** Years of seasons in every mode. Stops made-up seasons filling the table. */
export const MAX_RECORDS = 300;

/** The parts of a `pg` pool this needs. */
export type BattleRecordsPool = {
  connect(): Promise<{
    query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
    release(err?: Error): void;
  }>;
};

type SavedRow = {
  server: string;
  mode: string;
  schedule_id: string | number;
  owned_character_ids: number[] | null;
};

/**
 * Save each season, replacing an earlier import of the same one. One import
 * per user at a time: each reads the roster and the earlier rows only after
 * the one before it has committed, so none can undo another's.
 */
export async function writeBattleRecords(
  pool: BattleRecordsPool,
  input: {
    userId: string;
    records: BattleRecord[];
    /** When each season closes, by `mode:scheduleId`. */
    closes: Map<string, string>;
    /** Every character's game id, by `name_id`. */
    gameIds: Map<string, number>;
  },
  clock: () => number = Date.now,
): Promise<void> {
  const { userId, records, closes, gameIds } = input;
  if (records.length === 0) return;

  await inTransaction(pool, async (client) => {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('battle-records:' || $1, 0))",
      [userId],
    );
    const now = clock();
    const saved = (
      await client.query(
        `SELECT server, mode, schedule_id, owned_character_ids
         FROM public.user_battle_records WHERE user_id = $1`,
        [userId],
      )
    ).rows as SavedRow[];
    const [rosterRow] = (
      await client.query(
        "SELECT roster FROM public.user_rosters WHERE user_id = $1",
        [userId],
      )
    ).rows as { roster: RosterEntry[] | null }[];

    const stored = new Map(
      saved.map((row) => [
        battleRecordKey({ ...row, scheduleId: String(row.schedule_id) }),
        row.owned_character_ids,
      ]),
    );
    const keys = new Set([...stored.keys(), ...records.map(battleRecordKey)]);
    if (keys.size > MAX_RECORDS) throw error(400, "Too many battle records.");

    const roster = (rosterRow?.roster ?? []).flatMap((c) => {
      const id = c.isOwned ? gameIds.get(c.name_id) : undefined;
      return id === undefined ? [] : [id];
    });
    const rows = records.map((battle) => ({
      server: battle.server,
      mode: battle.mode,
      schedule_id: Number(battle.scheduleId),
      record: battle.record,
      owned_character_ids: ownedForRecord({
        battle,
        roster,
        closes: closes.get(`${battle.mode}:${battle.scheduleId}`) ?? null,
        stored: stored.get(battleRecordKey(battle)) ?? null,
        now,
      }),
    }));
    await client.query(
      `INSERT INTO public.user_battle_records
         (user_id, server, mode, schedule_id, record, owned_character_ids, updated_at)
       SELECT $1, r.server, r.mode, r.schedule_id, r.record, r.owned_character_ids, $3
       FROM jsonb_to_recordset($2::jsonb) AS r(
         server text, mode text, schedule_id bigint, record jsonb,
         owned_character_ids integer[]
       )
       ON CONFLICT (user_id, server, mode, schedule_id) DO UPDATE SET
         record = excluded.record,
         owned_character_ids = excluded.owned_character_ids,
         updated_at = excluded.updated_at`,
      [userId, JSON.stringify(rows), new Date(now).toISOString()],
    );
  });
}
