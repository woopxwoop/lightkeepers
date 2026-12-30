import assert from "node:assert/strict";
import { it } from "node:test";
import { loadBattles } from "./battles.js";

it("binds both history reads to the session and selects only marked menu records", async () => {
  const empty = { wins: [], reads: [] };
  const pool = {
    connect: async () => ({
      async query(sql: string, params?: unknown[]) {
        if (!sql.startsWith("SELECT")) return { rows: [] };
        assert.deepEqual(params, ["session"]);
        assert.match(
          sql,
          /FROM public.user_battle_teams t WHERE t.user_id = \$1/,
        );
        assert.match(
          sql,
          /FROM public.user_battle_records\s+WHERE user_id = \$1 AND mode = 'stygian' AND record->>'kind' = 'stygian-v1'/,
        );
        return { rows: [empty] };
      },
      release() {},
    }),
  };
  assert.deepEqual(await loadBattles(pool, "session"), empty);
});
