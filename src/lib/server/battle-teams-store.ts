/**
 * Writes `user_battle_teams` and each season's owned characters (ADR-0034),
 * always for one user.
 *
 * No `$env` imports: the route passes the real pool, tests a fake.
 */
import { error } from "@sveltejs/kit";
import {
  battleRecordKey,
  charactersUsed,
  ownedForSeason,
} from "#lib/boards/battle-records.js";
import type { BattleTeamsUpload } from "#lib/boards/battle-teams.js";
import {
  charactersInTeams,
  lockBattleRecords,
  storedSeasons,
  type BattleRecordsPool,
} from "#lib/server/battle-records-store.js";
import { inTransaction } from "#lib/server/transaction.js";

/** Years of replays in every mode. Stops made-up teams filling the table. */
export const MAX_TEAMS = 10_000;

/** Add the upload's teams. Nothing already stored is removed. */
export async function writeBattleTeams(
  pool: BattleRecordsPool,
  userId: string,
  upload: BattleTeamsUpload,
): Promise<void> {
  const { server, readAt, owned, teams, seasons } = upload;
  if (teams.length === 0) return;

  await inTransaction(pool, async (client) => {
    await lockBattleRecords(client, userId);

    await client.query(
      `INSERT INTO public.user_battle_teams
         (user_id, server, mode, schedule_id, difficulty, stage, part, team,
          traveler_element)
       SELECT $1, $2, t.mode, t.schedule_id, t.difficulty, t.stage, t.part,
              t.team, t.traveler_element
       FROM jsonb_to_recordset($3::jsonb) AS t(
         mode text, schedule_id bigint, difficulty integer, stage integer,
         part smallint, team integer[], traveler_element text
       )
       ON CONFLICT DO NOTHING`,
      [
        userId,
        server,
        JSON.stringify(
          teams.map((t) => ({
            mode: t.mode,
            schedule_id: Number(t.scheduleId),
            difficulty: t.difficulty,
            stage: t.stage,
            part: t.part,
            team: t.team,
            traveler_element: t.travelerElement,
          })),
        ),
      ],
    );
    const { rows: counted } = await client.query(
      `SELECT count(*)::int AS teams
       FROM public.user_battle_teams WHERE user_id = $1`,
      [userId],
    );
    if ((counted[0] as { teams: number }).teams > MAX_TEAMS)
      throw error(400, "Too many battle teams.");

    const stored = await storedSeasons(client, userId);
    const used = await charactersInTeams(client, userId);
    const lists = seasons.flatMap(({ mode, scheduleId, closes }) => {
      const key = battleRecordKey({ server, mode, scheduleId });
      const { record = null, owned: before = null } = stored.get(key) ?? {};
      const after = ownedForSeason({
        // The Battle Chronicle record stays, so the list has to fit it too.
        used: [
          ...(used.get(key) ?? []),
          ...(record ? charactersUsed(record) : []),
        ],
        closes,
        owned,
        readAt,
        stored: before,
      });
      return after === before
        ? []
        : [
            {
              mode,
              schedule_id: Number(scheduleId),
              owned_character_ids: after?.characters ?? null,
              owned_read_at: after?.readAt ?? null,
            },
          ];
    });
    if (lists.length === 0) return;
    // `record` is a Battle Chronicle import's; it stays as it is.
    await client.query(
      `INSERT INTO public.user_battle_records
         (user_id, server, mode, schedule_id, record, owned_character_ids,
          owned_read_at)
       SELECT $1, $2, s.mode, s.schedule_id, '{}'::jsonb,
              s.owned_character_ids, s.owned_read_at
       FROM jsonb_to_recordset($3::jsonb) AS s(
         mode text, schedule_id bigint, owned_character_ids integer[],
         owned_read_at timestamptz
       )
       ON CONFLICT (user_id, server, mode, schedule_id) DO UPDATE SET
         owned_character_ids = excluded.owned_character_ids,
         owned_read_at = excluded.owned_read_at,
         updated_at = now()`,
      [userId, server, JSON.stringify(lists)],
    );
  });
}
