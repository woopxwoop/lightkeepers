/**
 * Reads what a battle upload has to fit (ADR-0036), always for one user.
 *
 * No `$env` imports: the route passes the real pool, tests a fake.
 */
import { battleRecordKey, type OwnedList } from "#lib/boards/battle-records.js";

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
  record_read_at: string | null;
  server: string;
  mode: string;
  schedule_id: string | number;
  owned_character_ids: number[] | null;
  owned_read_at: Date | null;
};

/** The owned characters stored with each season, by `battleRecordKey`. */
export async function storedBattleSeasons(
  client: Awaited<ReturnType<BattleRecordsPool["connect"]>>,
  userId: string,
): Promise<
  Map<string, { owned: OwnedList | null; recordReadAt: string | null }>
> {
  const { rows } = await client.query(
    `SELECT server, mode, schedule_id, owned_character_ids, owned_read_at,
       CASE WHEN record->>'kind' = 'stygian-v1' THEN record->>'readAt' END AS record_read_at
     FROM public.user_battle_records WHERE user_id = $1`,
    [userId],
  );
  return new Map(
    (rows as SavedRow[]).map((row) => [
      battleRecordKey({ ...row, scheduleId: String(row.schedule_id) }),
      {
        recordReadAt: row.record_read_at,
        owned: row.owned_character_ids && {
          characters: row.owned_character_ids,
          readAt: row.owned_read_at?.toISOString() ?? null,
        },
      },
    ]),
  );
}
