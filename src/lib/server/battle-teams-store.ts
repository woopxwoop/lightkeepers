/**
 * Writes `user_battle_teams` and each season's owned characters (ADR-0034),
 * always for one user.
 *
 * No `$env` imports: the route passes the real pool, tests a fake.
 */
import { error } from "@sveltejs/kit";
import { battleRecordKey, ownedForSeason } from "#lib/boards/battle-records.js";
import type { BattleTeamsUpload } from "#lib/boards/battle-teams.js";
import {
  charactersInTeams,
  lockBattleRecords,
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

    const { rows: saved } = await client.query(
      `SELECT mode, schedule_id, owned_character_ids
       FROM public.user_battle_records WHERE user_id = $1 AND server = $2`,
      [userId, server],
    );
    const stored = new Map(
      (
        saved as {
          mode: string;
          schedule_id: string | number;
          owned_character_ids: number[] | null;
        }[]
      ).map((row) => [
        `${row.mode}:${row.schedule_id}`,
        row.owned_character_ids,
      ]),
    );
    const used = await charactersInTeams(client, userId);
    const lists = seasons.flatMap(({ mode, scheduleId, closes }) => {
      const before = stored.get(`${mode}:${scheduleId}`) ?? null;
      const after = ownedForSeason({
        used: used.get(battleRecordKey({ server, mode, scheduleId })) ?? [],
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
              owned_character_ids: after,
            },
          ];
    });
    if (lists.length === 0) return;
    // `record` is a Battle Chronicle import's; it stays as it is.
    await client.query(
      `INSERT INTO public.user_battle_records
         (user_id, server, mode, schedule_id, record, owned_character_ids)
       SELECT $1, $2, s.mode, s.schedule_id, '{}'::jsonb, s.owned_character_ids
       FROM jsonb_to_recordset($3::jsonb) AS s(
         mode text, schedule_id bigint, owned_character_ids integer[]
       )
       ON CONFLICT (user_id, server, mode, schedule_id) DO UPDATE SET
         owned_character_ids = excluded.owned_character_ids,
         updated_at = now()`,
      [userId, server, JSON.stringify(lists)],
    );
  });
}
