/**
 * Writes `user_battle_teams` and each season's owned characters (ADR-0036),
 * always for one user.
 *
 * No `$env` imports: the route passes the real pool, tests a fake.
 */
import { createHash } from "node:crypto";
import { error } from "@sveltejs/kit";
import { battleRecordKey, ownedForSeason } from "#lib/boards/battle-records.js";
import type {
  BattleTeam,
  BattleTeamsUpload,
} from "#lib/boards/battle-teams.js";
import {
  charactersInTeams,
  lockBattleRecords,
  storedBattleSeasons,
  type BattleRecordsPool,
} from "#lib/server/battle-records-store.js";
import { inTransaction } from "#lib/server/transaction.js";

/** Years of replays in every mode. Stops made-up teams filling the table. */
export const MAX_TEAMS = 10_000;

/** The `teams` key of ascending character ids, as the pipeline makes it. */
export function teamKey(team: number[]): string {
  return createHash("sha256").update(team.join("-")).digest("hex");
}

type Client = Awaited<ReturnType<BattleRecordsPool["connect"]>>;

/** The ids that `characters` lacks, such as one released today. */
async function charactersMissing(client: Client, teams: BattleTeam[]) {
  const ids = [...new Set(teams.flatMap((t) => t.team))];
  const { rows } = await client.query(
    `SELECT game_id FROM public.characters WHERE game_id = ANY($1::bigint[])`,
    [ids],
  );
  const known = new Set(
    (rows as { game_id: string | number }[]).map((row) => Number(row.game_id)),
  );
  return ids.filter((id) => !known.has(id)).sort((a, b) => a - b);
}

/** Add teams to the ones shared with the usage stats. */
async function shareTeams(client: Client, teams: BattleTeam[]) {
  const members = new Map(teams.map((t) => [teamKey(t.team), t.team]));
  // One order for everyone, so two uploads can't wait on each other.
  const keys = [...members.keys()].sort();
  await client.query(
    `INSERT INTO public.teams (team_key)
     SELECT unnest($1::text[]) ON CONFLICT DO NOTHING`,
    [keys],
  );
  const pairs = keys.flatMap((key) =>
    members.get(key)!.map((id) => ({ key, id })),
  );
  await client.query(
    `INSERT INTO public.team_characters (team_key, character_id)
     SELECT * FROM unnest($1::text[], $2::bigint[]) ON CONFLICT DO NOTHING`,
    [pairs.map((p) => p.key), pairs.map((p) => p.id)],
  );
}

/**
 * Add the upload's teams. Nothing already stored is removed. Teams with a
 * character the site doesn't know yet are left out, and the answer names it.
 */
export async function writeBattleTeams(
  pool: BattleRecordsPool,
  userId: string,
  upload: BattleTeamsUpload,
): Promise<{ saved: number; unknownCharacters: number[] }> {
  const { server, readAt, owned } = upload;
  if (upload.teams.length === 0) return { saved: 0, unknownCharacters: [] };

  return inTransaction(pool, async (client) => {
    await lockBattleRecords(client, userId);

    const unknownCharacters = await charactersMissing(client, upload.teams);
    const teams = upload.teams.filter(
      (t) => !t.team.some((id) => unknownCharacters.includes(id)),
    );
    const seasons = upload.seasons.filter((s) =>
      teams.some((t) => t.mode === s.mode && t.scheduleId === s.scheduleId),
    );
    const answer = { saved: seasons.length, unknownCharacters };
    if (teams.length === 0) return answer;
    await shareTeams(client, teams);

    await client.query(
      `INSERT INTO public.user_battle_teams
         (user_id, server, mode, schedule_id, difficulty, stage, part,
          team_key, traveler_element, best_result, best_seconds)
       SELECT $1, $2, t.mode, t.schedule_id, t.difficulty, t.stage, t.part,
              t.team_key, t.traveler_element, t.best_result, t.best_seconds
       FROM jsonb_to_recordset($3::jsonb) AS t(
         mode text, schedule_id bigint, difficulty integer, stage integer,
         part smallint, team_key text, traveler_element text,
         best_result smallint, best_seconds integer
       )
       ON CONFLICT (user_id, server, mode, schedule_id, difficulty, stage,
                    part, team_key, traveler_element)
       -- greatest and least skip nulls.
       DO UPDATE SET
         best_result = greatest(user_battle_teams.best_result,
                                excluded.best_result),
         best_seconds = least(user_battle_teams.best_seconds,
                              excluded.best_seconds),
         updated_at = now()
       WHERE excluded.best_result
             > coalesce(user_battle_teams.best_result, -1)
          OR excluded.best_seconds
             < coalesce(user_battle_teams.best_seconds, 2147483647)`,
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
            team_key: teamKey(t.team),
            traveler_element: t.travelerElement,
            best_result: t.result,
            best_seconds: t.seconds,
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

    const stored = await storedBattleSeasons(client, userId);
    const used = await charactersInTeams(client, userId);
    const lists = seasons.flatMap(({ mode, scheduleId, closes, record }) => {
      if (closes === null) return [];
      const key = battleRecordKey({ server, mode, scheduleId });
      const previous = stored.get(key);
      const before = previous?.owned ?? null;
      const newer =
        record &&
        !record.run?.fights.some((f) =>
          f.team.some((id) => unknownCharacters.includes(id)),
        ) &&
        (!previous?.recordReadAt ||
          Date.parse(readAt) > Date.parse(previous.recordReadAt));
      const after = ownedForSeason({
        used: used.get(key) ?? [],
        closes,
        owned,
        readAt,
        stored: before,
      });
      return after === before && !newer
        ? []
        : [
            {
              record: newer ? record : null,
              mode,
              schedule_id: Number(scheduleId),
              owned_character_ids: after?.characters ?? null,
              owned_read_at: after?.readAt ?? null,
            },
          ];
    });
    if (lists.length === 0) return answer;
    await client.query(
      `INSERT INTO public.user_battle_records
         (user_id, server, mode, schedule_id, record, owned_character_ids,
          owned_read_at)
       SELECT $1, $2, s.mode, s.schedule_id, coalesce(s.record, '{}'::jsonb),
              s.owned_character_ids, s.owned_read_at
       FROM jsonb_to_recordset($3::jsonb) AS s(
         mode text, schedule_id bigint, record jsonb, owned_character_ids integer[],
         owned_read_at timestamptz
       )
       ON CONFLICT (user_id, server, mode, schedule_id) DO UPDATE SET
         record = CASE WHEN excluded.record = '{}'::jsonb THEN user_battle_records.record ELSE excluded.record END,
         owned_character_ids = excluded.owned_character_ids,
         owned_read_at = excluded.owned_read_at,
         updated_at = now()`,
      [userId, server, JSON.stringify(lists)],
    );
    return answer;
  });
}
