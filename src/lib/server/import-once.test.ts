/**
 * Rule: an import replaces the row's gear once. Sent again it writes only its
 * roster, and has the same date, so its materials can't replace newer ones. The orders it can happen in are in `sync/roster.fuzz.test.ts` and
 * `app/owned-materials.fuzz.test.ts`.
 */
import assert from "node:assert/strict";
import { it } from "node:test";
import { nextRev } from "./account-doc.ts";
import { writeImportOnce } from "./import-once.ts";

/** The clock stands still: everything happens in one millisecond. */
const NOW = Date.UTC(2026, 0, 1);

function table() {
  const state = {
    row: null as Record<string, unknown> | null,
    rev: null as string | null,
  };
  const rev = () => state.rev;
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
        now: () => NOW,
      },
      async (columns) => {
        state.row = { ...state.row, ...columns };
        state.rev = nextRev(state.rev, NOW);
        return { status: "written", rev: rev()! };
      },
    );
  return { state, rev, send };
}

it("saves an import's gear once, also after later ones", async () => {
  const { state, rev, send } = table();
  const first = await send("a");
  assert.ok(first.status === "written" && "savedAt" in first);
  const twice = await send("a");
  assert.ok("weaponsReplaced" in twice && !twice.weaponsReplaced);
  await send("b");
  const again = await send("a");
  assert.ok("weaponsReplaced" in again && again.weaponsReplaced);
  assert.deepEqual(
    [state.row?.roster, state.row?.weapons, again.status],
    ["a", "b", "written"],
  );
  assert.ok("savedAt" in again && again.savedAt === first.savedAt);
  assert.ok(first.savedAt <= first.rev);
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

it("dates each import after the last, even in the same millisecond", async () => {
  const { send } = table();
  const dates: string[] = [];
  for (const id of ["a", "b", "c"]) {
    const sent = await send(id);
    assert.ok("savedAt" in sent);
    dates.push(sent.savedAt);
  }
  assert.deepEqual([...new Set(dates)].sort(), dates);
});
