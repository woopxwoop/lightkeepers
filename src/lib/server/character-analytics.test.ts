import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { it, mock } from "node:test";

type Reply = { data: unknown[] | null; error: { message: string } | null };
const db: { calls: string[]; reply: Reply } = {
  calls: [],
  reply: { data: [], error: null },
};
Object.assign(globalThis, {
  analyticsTestRpc: async (name: string, args: { p_name_id: string }) => {
    db.calls.push(`${name} ${args.p_name_id}`);
    return db.reply;
  },
});

// Both read Kit's private env, which plain tsx can't resolve.
const stubs: Record<string, string> = {
  "#lib/server/valkey.js":
    "export async function valkeyGetJsonWithTtl() {} export async function valkeySetJson() {}",
  "#lib/server/supabaseServer.js":
    "export const serverDb = { rpc: globalThis.analyticsTestRpc };",
};
registerHooks({
  resolve: (specifier, context, next) =>
    specifier in stubs
      ? { url: `data:text/javascript,${stubs[specifier]}`, shortCircuit: true }
      : next(specifier, context),
});
const { getCharacterAnalytics } = await import("./character-analytics.ts");

it("remembers each character and mode apart, but not a failure", async () => {
  mock.method(console, "error", () => {});
  db.reply = { data: null, error: { message: "private detail" } };
  await assert.rejects(getCharacterAnalytics("HuTao", "abyss"), {
    status: 500,
  });
  db.reply = { data: null, error: null };

  const asked = async (nameId: string, mode: "abyss" | "stygian") => {
    db.calls = [];
    const payload = await getCharacterAnalytics(nameId, mode);
    assert.deepEqual([payload.nameId, payload.mode], [nameId, mode]);
    return db.calls.length;
  };
  assert.equal(await asked("HuTao", "abyss"), 2);
  assert.equal(await asked("HuTao", "stygian"), 3);
  assert.equal(await asked("Furina", "abyss"), 2);
  assert.equal(await asked("HuTao", "abyss"), 0);
  assert.equal(await asked("HuTao", "stygian"), 0);
});
