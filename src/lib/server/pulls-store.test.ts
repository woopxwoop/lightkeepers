/**
 * What the store asks the database, on a fake. `pulls-store.db.test.ts` runs
 * the same code on a real one.
 */
import assert from "node:assert/strict";
import { it, mock } from "node:test";
import { isHttpError } from "@sveltejs/kit";
import type { Pull } from "../pulls/pull.ts";
import { loadPulls, savePulls } from "./pulls-store.ts";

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
