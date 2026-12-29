/**
 * Rule: an import replaces the row's gear once. Sent again it writes only its
 * roster, and says when it was first saved, so its materials can't replace newer
 * ones. The orders it can happen in are in `sync/roster.fuzz.test.ts` and
 * `app/owned-materials.fuzz.test.ts`.
 */
import assert from "node:assert/strict";
import { it } from "node:test";
import { writeImportOnce } from "./import-once.ts";

function table() {
  const state = { row: null as Record<string, unknown> | null, rev: 0 };
  const rev = () =>
    state.row && new Date(Date.UTC(2026, 0, 1, 0, 0, state.rev)).toISOString();
  const send = (id: string, baseRev = rev()) =>
    writeImportOnce(
      {
        read: async (_user, column) => ({
          data: state.row?.[column] ?? null,
          rev: rev(),
          error: null,
        }),
      },
      {
        userId: "u",
        id,
        baseRev,
        columns: { roster: id },
        gear: { weapons: id },
        now: () => Date.UTC(2026, 0, 1),
      },
      async (columns) => {
        state.row = { ...state.row, ...columns };
        state.rev += 1;
        return { status: "written", rev: rev()! };
      },
    );
  return { state, rev, send };
}

it("saves an import's gear once, also after later ones", async () => {
  const { state, rev, send } = table();
  const first = await send("a");
  assert.ok(first.status === "written" && !("firstSavedAt" in first));
  await send("b");
  const again = await send("a");
  assert.deepEqual(
    [state.row?.roster, state.row?.weapons, again.status],
    ["a", "b", "written"],
  );
  assert.ok("firstSavedAt" in again && again.firstSavedAt! <= first.rev);
  assert.ok("rev" in again && again.rev === rev());
});

it("writes nothing on an old revision", async () => {
  const { state, send } = table();
  await send("a");
  const before = structuredClone(state);
  assert.equal((await send("b", null)).status, "conflict");
  assert.equal(
    (await send("b", "2020-01-01T00:00:00.000Z")).status,
    "conflict",
  );
  assert.deepEqual(state, before);
});

it("remembers the last imports only, whatever the column held", async () => {
  const { state, send } = table();
  await send("a");
  state.row!.saved_imports = "junk";
  for (let i = 0; i < 30; i++) await send(`i${i}`);
  const kept = state.row!.saved_imports as { id: string }[];
  assert.deepEqual([kept.length, kept.at(-1)!.id], [20, "i29"]);
});
