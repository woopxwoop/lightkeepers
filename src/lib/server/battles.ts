import type { BattleTeam, StygianRecord } from "#lib/boards/battle-teams.js";
import type { BattleRecordsPool } from "#lib/server/battle-records-store.js";
import { inTransaction } from "#lib/server/transaction.js";
import { assertNoDbError } from "#lib/server/validation/core.js";

type Key = { account: string; server: string; scheduleId: string };
export type Battles = {
  wins: (Key & BattleTeam)[];
  reads: (Key & StygianRecord)[];
};

// One snapshot for teams and records. The pool avoids PostgREST's row cap.
export async function loadBattles(
  pool: BattleRecordsPool,
  account: string,
): Promise<Battles> {
  return inTransaction(pool, async (client) => {
    const { rows } = await client.query(
      `SELECT
   to_jsonb(ARRAY(SELECT jsonb_build_object(
     'account', t.user_id, 'server', t.server, 'mode', t.mode,
     'scheduleId', t.schedule_id::text, 'difficulty', t.difficulty,
     'stage', t.stage, 'part', t.part, 'travelerElement', t.traveler_element,
     'result', t.best_result, 'seconds', t.best_seconds,
     'team', ARRAY(SELECT character_id FROM public.team_characters
                   WHERE team_key = t.team_key ORDER BY character_id))
   FROM public.user_battle_teams t WHERE t.user_id = $1
   ORDER BY t.server, t.mode, t.schedule_id DESC, t.difficulty DESC,
            t.stage, t.part, t.team_key, t.traveler_element)) AS wins,
   to_jsonb(ARRAY(SELECT jsonb_build_object(
     'account', user_id, 'server', server, 'scheduleId', schedule_id::text,
     'kind', record->'kind', 'readAt', record->'readAt', 'run', record->'run')
   FROM public.user_battle_records
   WHERE user_id = $1 AND mode = 'stygian' AND record->>'kind' = 'stygian-v1'
   ORDER BY server, schedule_id DESC)) AS reads`,
      [account],
    );
    return rows[0] as Battles;
  }).catch((err: unknown) => {
    assertNoDbError("loadBattles", {
      code: (err as { code?: string } | null)?.code,
    });
    throw err;
  });
}
