import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { it, mock } from "node:test";

type Reply = { data: unknown[] | null; error: { message: string } | null };
const db: { calls: number[]; reply: Reply } = {
  calls: [],
  reply: { data: null, error: { message: "private detail" } },
};
Object.assign(globalThis, {
  enemyTeamsTestRpc: async (_name: string, args: { p_enemy_id: number }) => {
    db.calls.push(args.p_enemy_id);
    return db.reply;
  },
});

// Both read Kit's private env, which plain tsx can't resolve.
const stubs: Record<string, string> = {
  "#lib/server/valkey.js":
    "export async function valkeyGetJsonWithTtl() {} export async function valkeySetJson() {}",
  "#lib/server/supabaseServer.js":
    "export const serverDb = { rpc: globalThis.enemyTeamsTestRpc };",
};
registerHooks({
  resolve: (specifier, context, next) =>
    specifier in stubs
      ? { url: `data:text/javascript,${stubs[specifier]}`, shortCircuit: true }
      : next(specifier, context),
});
const { getStygianEnemyTeams } = await import("./stygian-enemy-teams.ts");

it("remembers each enemy apart, but not a failure", async () => {
  mock.method(console, "error", () => {});
  await assert.rejects(getStygianEnemyTeams(1), { status: 500 });

  const first = [{ team: "first" }];
  const second = [{ team: "second" }];
  db.reply = { data: first, error: null };
  assert.deepEqual(await getStygianEnemyTeams(1), { enemyId: 1, teams: first });
  db.reply = { data: second, error: null };
  assert.deepEqual(await getStygianEnemyTeams(2), {
    enemyId: 2,
    teams: second,
  });
  assert.deepEqual(await getStygianEnemyTeams(1), { enemyId: 1, teams: first });
  assert.deepEqual(db.calls, [1, 1, 2]);
});
