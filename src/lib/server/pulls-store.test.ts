/**
 * What the store asks the database, on a fake. `pulls-store.db.test.ts` runs
 * the same code on a real one.
 */
import assert from "node:assert/strict";
import { it, mock } from "node:test";
import { isHttpError } from "@sveltejs/kit";
import type { Pull } from "../pulls/pull.ts";
import { withMadeUpIds } from "../pulls/made-up-id.ts";
import { loadPulls, removePulls, savePulls } from "./pulls-store.ts";

const UID = "600000001";
const pull = (id: string, over: Partial<Pull> = {}): Pull => ({
  id,
  banner: "301",
  itemId: "11301",
  rank: 3,
  time: "2026-01-02 03:04:05",
  ...over,
});

function fakePool(options: { saved?: object[]; fail?: Error } = {}) {
  const queries: { sql: string; values?: unknown[] }[] = [];
  return {
    queries,
    log: () => queries.map(({ sql }) => /^INSERT INTO \S+|^\w+/.exec(sql)![0]),
    connect: async () => ({
      async query(text: string, values?: unknown[]) {
        const sql = text.trim();
        queries.push({ sql, values });
        if (options.fail && sql.startsWith("INSERT")) throw options.fail;
        if (sql.includes("count(*)")) return { rows: [{ pulls: 1 }] };
        if (sql.includes("FROM public.user_pulls"))
          return { rows: options.saved ?? [] };
        return { rows: [] };
      },
      release: () => {},
    }),
  };
}

it("locks the user before reading, and writes in the same transaction", async () => {
  const pool = fakePool();
  const pulls = [pull("1"), pull("2")];
  assert.deepEqual(await savePulls(pool, "u1", { uid: UID, pulls }), {
    added: 2,
  });
  assert.deepEqual(pool.log(), [
    "BEGIN",
    "SET",
    "SELECT",
    "SELECT",
    "SELECT",
    "INSERT INTO public.user_pulls",
    "DELETE",
    "INSERT INTO public.user_pull_reads",
    "SELECT",
    "COMMIT",
  ]);
  assert.match(pool.queries[2]!.sql, /pg_advisory_xact_lock/);
});

it("names the user in every query on their rows", async () => {
  const pool = fakePool();
  await savePulls(pool, "u1", { uid: UID, pulls: [pull("1"), pull("2")] });
  await loadPulls(pool, "u1");
  const onRows = pool.queries.filter(({ sql }) => sql.includes("user_pull"));
  assert.equal(onRows.length, 8);
  for (const { sql, values } of onRows) {
    assert.match(sql, /user_id = \$1|SELECT \$1, \$2/);
    assert.equal(values![0], "u1");
  }
});

it("saves nothing when a pull disagrees with a saved one", async () => {
  const saved = { uid: UID, ...pull("1", { rank: 5 }), latestTime: null };
  const pool = fakePool({ saved: [saved] });
  await assert.rejects(
    savePulls(pool, "u1", { uid: UID, pulls: [pull("1"), pull("2")] }),
    (err) => isHttpError(err, 409),
  );
  assert.ok(!pool.log().some((entry) => entry.startsWith("INSERT")));
  assert.equal(pool.log().at(-1), "ROLLBACK");
});

it("holds one connection however many imports a player sends at once", async () => {
  let held = 0;
  let most = 0;
  const fake = fakePool();
  const pool = {
    async connect() {
      most = Math.max(most, ++held);
      const client = await fake.connect();
      return { ...client, release: () => void held-- };
    },
  };
  const save = (user: string, id: string) =>
    savePulls(pool, user, { uid: UID, pulls: [pull(id)] });
  await Promise.all(["1", "2", "3", "4"].map((id) => save("u1", id)));
  assert.equal(most, 1);
  await Promise.all([save("u1", "1"), save("u2", "1")]);
  assert.equal(most, 2, "players don't wait for each other");
});

it("goes on with the next import after one fails", async () => {
  const pool = fakePool({
    saved: [{ uid: UID, ...pull("1"), latestTime: null }],
  });
  const [bad, good] = await Promise.allSettled([
    savePulls(pool, "u1", { uid: UID, pulls: [pull("1", { rank: 5 })] }),
    savePulls(pool, "u1", { uid: UID, pulls: [pull("2")] }),
  ]);
  assert.equal(bad.status, "rejected");
  assert.equal(good.status, "fulfilled");
});

it("logs a database error without the row it repeats", async () => {
  const logged = mock.method(console, "error", () => {});
  try {
    const fail = Object.assign(new Error(`row ${UID}`), {
      code: "23514",
      detail: `Failing row contains (u1, ${UID}, 1).`,
    });
    await assert.rejects(
      savePulls(fakePool({ fail }), "u1", { uid: UID, pulls: [pull("1")] }),
      (err) => isHttpError(err, 500) && !err.body.message.includes(UID),
    );
    assert.deepEqual(
      logged.mock.calls.map((call) => call.arguments),
      [["[pulls] database error:", "23514"]],
    );
  } finally {
    logged.mock.restore();
  }
});

it("removes a made-up ID once the pull has its real one", async () => {
  const [madeUp] = withMadeUpIds([pull("")]);
  const pool = fakePool({ saved: [{ uid: UID, ...madeUp, latestTime: null }] });
  const real = pull("1767323000000000001");
  const { added } = await savePulls(pool, "u1", { uid: UID, pulls: [real] });
  assert.equal(added, 0);
  const removal = pool.queries.find(({ sql }) => sql.startsWith("DELETE"));
  assert.match(removal!.sql, /user_id = \$1 AND uid = \$2 AND id = ANY/);
  assert.deepEqual(removal!.values, ["u1", UID, [madeUp!.id]]);
});

it("removes one game account of one user", async () => {
  const pool = fakePool();
  await removePulls(pool, "u1", UID);
  assert.deepEqual(pool.log(), [
    "BEGIN",
    "SET",
    "SELECT",
    "DELETE",
    "DELETE",
    "COMMIT",
  ]);
  for (const { sql, values } of pool.queries.slice(3, 5)) {
    assert.match(sql, /WHERE user_id = \$1 AND uid = \$2$/);
    assert.deepEqual(values, ["u1", UID]);
  }
});

it("saves the rank too when a made-up ID goes to another pull", async () => {
  const three = { ...pull(""), itemId: "11301", rank: 3 as const };
  const five = { ...pull(""), itemId: "11501", rank: 5 as const };
  const [saved] = withMadeUpIds([three]);
  const pool = fakePool({ saved: [{ uid: UID, ...saved, latestTime: null }] });
  const pulls = withMadeUpIds([five, three]);
  assert.equal((await savePulls(pool, "u1", { uid: UID, pulls })).added, 1);
  const insert = pool.queries.find(({ sql }) => sql.startsWith("INSERT"));
  assert.match(insert!.sql, /rank = excluded\.rank/);
  assert.deepEqual(
    JSON.parse(String(insert!.values![2])).map((p: Pull) => [p.id, p.rank]),
    pulls.map((p) => [p.id, p.rank]),
  );
});
