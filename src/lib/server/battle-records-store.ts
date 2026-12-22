/**
 * Writes `user_battle_records` (ADR-0034), always for one user.
 *
 * No `$env` imports: the route passes the real pool, tests a fake.
 */
import { error } from "@sveltejs/kit";
import {
  battleRecordKey,
  ownedForRecord,
  type BattleRecord,
  type OwnedList,
} from "#lib/boards/battle-records.js";
import { inTransaction } from "#lib/server/transaction.js";

/** Years of seasons in every mode. Stops made-up seasons filling the table. */
export const MAX_RECORDS = 300;

/** The parts of a `pg` pool this needs. */
export type BattleRecordsPool = {
  connect(): Promise<{
    query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
    release(err?: Error): void;
  }>;
};

/** One battle upload per user at a time, until the transaction ends. */
export async function lockBattleRecords(
  client: Awaited<ReturnType<BattleRecordsPool["connect"]>>,
  userId: string,
): Promise<void> {
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('battle-records:' || $1, 0))",
    [userId],
  );
}

/**
 * Every character in the user's saved teams, by `battleRecordKey`. A season's
 * owned list has to cover them all, not just the ones in one upload.
 */
export async function charactersInTeams(
  client: Awaited<ReturnType<BattleRecordsPool["connect"]>>,
  userId: string,
): Promise<Map<string, number[]>> {
  const { rows } = await client.query(
    `SELECT server, mode, schedule_id, array_agg(DISTINCT character_id) AS characters
     FROM public.user_battle_teams
     JOIN public.team_characters USING (team_key)
     WHERE user_id = $1 GROUP BY server, mode, schedule_id`,
    [userId],
  );
  return new Map(
    (
      rows as {
        server: string;
        mode: string;
        schedule_id: string | number;
        /** `pg` returns bigint as text. */
        characters: (string | number)[];
      }[]
    ).map((row) => [
      battleRecordKey({ ...row, scheduleId: String(row.schedule_id) }),
      row.characters.map(Number),
    ]),
  );
}

type SavedRow = {
  server: string;
  mode: string;
  schedule_id: string | number;
  /** `{}` when only the owned characters are known. */
  record: object;
  owned_character_ids: number[] | null;
  owned_read_at: Date | null;
};

/** The user's stored seasons, by `battleRecordKey`. */
export async function storedSeasons(
  client: Awaited<ReturnType<BattleRecordsPool["connect"]>>,
  userId: string,
): Promise<
  Map<string, { record: BattleRecord | null; owned: OwnedList | null }>
> {
  const { rows } = await client.query(
    `SELECT server, mode, schedule_id, record, owned_character_ids,
            owned_read_at
     FROM public.user_battle_records WHERE user_id = $1`,
    [userId],
  );
  return new Map(
    (rows as SavedRow[]).map((row) => {
      const { server, mode, record } = row;
      const season = { server, mode, scheduleId: String(row.schedule_id) };
      return [
        battleRecordKey(season),
        {
          record:
            Object.keys(record).length > 0
              ? ({ ...season, record } as BattleRecord)
              : null,
          owned: row.owned_character_ids && {
            characters: row.owned_character_ids,
            readAt: row.owned_read_at?.toISOString() ?? null,
          },
        },
      ];
    }),
  );
}

/**
 * Save each season, replacing an earlier import of the same one. One import
 * per user at a time: each reads the earlier rows only after the one before it
 * has committed, so none can undo another's.
 */
export async function writeBattleRecords(
  pool: BattleRecordsPool,
  input: {
    userId: string;
    records: BattleRecord[];
    /** The account's characters when it was refreshed. */
    owned: number[];
    refreshedAt: string;
  },
): Promise<void> {
  const { userId, records, owned, refreshedAt } = input;
  if (records.length === 0) return;

  await inTransaction(pool, async (client) => {
    await lockBattleRecords(client, userId);
    const stored = await storedSeasons(client, userId);
    const keys = new Set([...stored.keys(), ...records.map(battleRecordKey)]);
    // Team uploads add seasons too, so an account can already be past this.
    if (keys.size > MAX_RECORDS && keys.size > stored.size)
      throw error(400, "Too many battle records.");

    const used = await charactersInTeams(client, userId);
    const rows = records.map((battle) => {
      const list = ownedForRecord({
        battle,
        owned,
        refreshedAt,
        stored: stored.get(battleRecordKey(battle))?.owned ?? null,
        usedInTeams: used.get(battleRecordKey(battle)),
      });
      return {
        server: battle.server,
        mode: battle.mode,
        schedule_id: Number(battle.scheduleId),
        record: battle.record,
        owned_character_ids: list?.characters ?? null,
        owned_read_at: list?.readAt ?? null,
      };
    });
    await client.query(
      `INSERT INTO public.user_battle_records
         (user_id, server, mode, schedule_id, record, owned_character_ids,
          owned_read_at, updated_at)
       SELECT $1, r.server, r.mode, r.schedule_id, r.record,
              r.owned_character_ids, r.owned_read_at, now()
       FROM jsonb_to_recordset($2::jsonb) AS r(
         server text, mode text, schedule_id bigint, record jsonb,
         owned_character_ids integer[], owned_read_at timestamptz
       )
       ON CONFLICT (user_id, server, mode, schedule_id) DO UPDATE SET
         record = excluded.record,
         owned_character_ids = excluded.owned_character_ids,
         owned_read_at = excluded.owned_read_at,
         updated_at = excluded.updated_at`,
      [userId, JSON.stringify(rows)],
    );
  });
}
