/**
 * Achievements in a companion upload: what is accepted, and what is kept.
 *
 * Run: pnpm exec tsx --test src/lib/server/user-achievements.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { achievementsTable, type AchievementsDb } from "./user-achievements.ts";
import { requireAchievements } from "./validation/achievements.ts";

const sent = () => ({
  finished: [{ id: 80002, finishedAt: 1_650_000_001 }, { id: 80001 }],
  inProgress: [{ id: 81006, progress: 5, total: 65 }],
});

/** `user_achievements` in memory. */
function fakeDb() {
  const rows = new Map<string, Record<string, unknown>>();
  const fail: { read?: unknown; write?: unknown } = {};
  let writes = 0;
  const db = {
    from: () => ({
      select: () => ({
        eq: (_column: string, userId: string) => ({
          maybeSingle: async () => ({
            data: fail.read ? null : (rows.get(userId) ?? null),
            error: fail.read ?? null,
          }),
        }),
      }),
      upsert: async (row: Record<string, unknown>) => {
        if (fail.write) return { data: null, error: fail.write };
        // Through JSON, as the database would return it.
        rows.set(String(row.user_id), JSON.parse(JSON.stringify(row)));
        writes += 1;
        return { data: null, error: null };
      },
    }),
  } as unknown as AchievementsDb;
  return { db, rows, fail, writes: () => writes };
}

describe("requireAchievements", () => {
  it("keeps only the known fields, in order of id", () => {
    const body = sent();
    Object.assign(body.finished[0], { extra: "x" });
    assert.deepEqual(requireAchievements(body), {
      finished: [{ id: 80001 }, { id: 80002, finishedAt: 1_650_000_001 }],
      inProgress: [{ id: 81006, progress: 5, total: 65 }],
    });
  });

  it("reads a missing field as unknown, not as none", () => {
    assert.equal(requireAchievements(undefined), null);
  });

  it("refuses what it can't read or what would clear the stored ones", () => {
    const row = { id: 81006, progress: 5, total: 65 };
    for (const bad of [
      null,
      [],
      "x",
      { finished: [{ id: 80001 }] },
      { finished: [], inProgress: [row] },
      { ...sent(), finished: [null] },
      { ...sent(), finished: [{ id: "80001" }] },
      { ...sent(), finished: [{ id: 80001, finishedAt: null }] },
      { ...sent(), finished: [{ id: 80001 }, { id: 80001 }] },
      { ...sent(), finished: [{ id: 81006 }] },
      { ...sent(), inProgress: [{ ...row, progress: -1 }] },
      { ...sent(), inProgress: [{ ...row, total: 0 }] },
      {
        finished: Array.from({ length: 5_001 }, (_, i) => ({ id: i + 1 })),
        inProgress: [],
      },
    ]) {
      assert.throws(
        () => requireAchievements(bad),
        (err: { status?: number }) => err.status === 400,
        JSON.stringify(bad)?.slice(0, 80),
      );
    }
  });
});

describe("achievementsTable", () => {
  it("replaces only that user's row, and writes nothing when unchanged", async () => {
    const { db, rows, writes } = fakeDb();
    const table = achievementsTable(db);
    const first = requireAchievements(sent());
    assert.equal((await table.save("a", first)).changed, true);
    assert.equal((await table.save("a", first)).changed, false);
    assert.equal(writes(), 1);

    const next = requireAchievements({
      finished: [...sent().finished, { id: 81006, finishedAt: 1_700_000_000 }],
      inProgress: [],
    });
    assert.equal((await table.save("b", first)).changed, true);
    assert.equal((await table.save("a", next)).changed, true);
    assert.deepEqual(rows.get("a")?.achievements, next);
    assert.deepEqual(rows.get("b")?.achievements, first);
  });

  it("loads what was saved, and null before the first upload", async () => {
    const { db, fail } = fakeDb();
    const table = achievementsTable(db);
    const stored = requireAchievements(sent());
    await table.save("a", stored);
    assert.deepEqual(await table.load("a"), { data: stored, error: null });
    assert.deepEqual(await table.load("b"), { data: null, error: null });
    fail.read = new Error("database is down");
    assert.deepEqual(await table.load("a"), { data: null, error: fail.read });
  });

  it("an older companion's upload leaves the stored ones alone", async () => {
    const { db, rows, writes } = fakeDb();
    const table = achievementsTable(db);
    const stored = requireAchievements(sent());
    await table.save("a", stored);
    assert.deepEqual(await table.save("a", requireAchievements(undefined)), {
      changed: false,
      error: null,
    });
    assert.deepEqual(rows.get("a")?.achievements, stored);
    assert.equal(writes(), 1);
  });

  it("reports a failed read or write as not saved", async () => {
    for (const step of ["read", "write"] as const) {
      const { db, fail, writes } = fakeDb();
      fail[step] = new Error("database is down");
      const saved = await achievementsTable(db).save(
        "a",
        requireAchievements(sent()),
      );
      assert.deepEqual(saved, { changed: false, error: fail[step] });
      assert.equal(writes(), 0);
    }
  });
});
