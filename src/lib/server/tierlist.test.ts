import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { it, mock } from "node:test";
import { computeTierList, usageRowsFromView } from "#lib/boards/tierlist.js";
import { e2eCharacters } from "#lib/e2e/fixtures.js";

const characters = e2eCharacters();
const usage = characters.map((c, i) => ({
  character_id: c.game_id,
  avg_usage_rate: 10 + i,
  cycles: 3,
}));
type Reply = { data: unknown[] | null; error: { message: string } | null };
const db: { calls: number; reply: Reply } = {
  calls: 0,
  reply: { data: null, error: { message: "private detail" } },
};
Object.assign(globalThis, {
  tierListTestSelect: async () => {
    db.calls++;
    return db.reply;
  },
  tierListTestCharacters: async () => characters,
});

// These read Kit's private env, which plain tsx can't resolve.
const stubs: Record<string, string> = {
  "#lib/server/valkey.js":
    "export async function valkeyGetJsonWithTtl() {} export async function valkeySetJson() {}",
  "#lib/server/supabaseServer.js":
    "export const serverDb = { from: () => ({ select: globalThis.tierListTestSelect }) };",
  "#lib/server/characters.js":
    "export const loadCharacters = globalThis.tierListTestCharacters;",
};
registerHooks({
  resolve: (specifier, context, next) =>
    specifier in stubs
      ? { url: `data:text/javascript,${stubs[specifier]}`, shortCircuit: true }
      : next(specifier, context),
});
const { getTierList } = await import("./tierlist.ts");

it("remembers the tier list, but not a failure", async () => {
  mock.method(console, "error", () => {});
  await assert.rejects(getTierList(), { status: 500 });

  db.reply = { data: usage, error: null };
  const list = await getTierList();
  const rows = usageRowsFromView(
    usage as Parameters<typeof usageRowsFromView>[0],
  );
  assert.ok(rows.length > 0);
  assert.deepEqual(list, computeTierList(rows, characters));
  assert.deepEqual(await getTierList(), list);
  assert.equal(db.calls, 2);
});
