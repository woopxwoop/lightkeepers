/**
 * Sync keys: what is stored, and which requests a key matches.
 *
 * Run: pnpm exec tsx --test src/lib/server/sync-keys.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bearerSyncKey, syncKeyTable, type SyncKeyDb } from "./sync-keys.ts";

type Row = Record<string, string | null>;

/** `sync_keys` in memory, with `user_id` as its primary key. */
function fakeDb() {
  const rows = new Map<string, Row>();
  const where = (column: string, value: string) =>
    [...rows.values()].filter((row) => row[column] === value);
  const ok = <T>(data: T) => Promise.resolve({ data, error: null });
  const db = {
    from: () => ({
      select: () => ({
        eq: (column: string, value: string) => ({
          maybeSingle: () => ok(where(column, value)[0] ?? null),
        }),
      }),
      upsert: (row: Row) => {
        rows.set(row.user_id!, row);
        return ok(null);
      },
      update: (patch: Row) => ({
        eq: (column: string, value: string) => ({
          select: () =>
            ok(where(column, value).map((row) => Object.assign(row, patch))),
        }),
      }),
      delete: () => ({
        eq: (column: string, value: string) => {
          for (const row of where(column, value)) rows.delete(row.user_id!);
          return ok(null);
        },
      }),
    }),
  } as unknown as SyncKeyDb;
  return { db, rows };
}

const request = (authorization?: string) =>
  new Request("http://localhost/api/sync/upload", {
    method: "POST",
    headers: authorization ? { authorization } : {},
  });

describe("syncKeyTable", () => {
  it("stores a hash, never the key", async () => {
    const { db, rows } = fakeDb();
    const { key } = await syncKeyTable(db).create("u1");
    assert.match(key, /^lksync_[\w-]{43}$/);
    const stored = JSON.stringify([...rows.values()]);
    assert.ok(!stored.includes(key));
    assert.ok(!stored.includes(key.slice("lksync_".length)));
  });

  it("finds the key's own user and records the use", async () => {
    const keys = syncKeyTable(fakeDb().db, () => Date.parse("2026-12-19"));
    const a = await keys.create("a");
    const b = await keys.create("b");
    assert.notEqual(a.key, b.key);
    assert.equal((await keys.info("a")).data?.lastUsedAt, null);
    assert.equal((await keys.userFor(a.key)).userId, "a");
    assert.equal(
      (await keys.info("a")).data?.lastUsedAt,
      "2026-12-19T00:00:00.000Z",
    );
    assert.equal((await keys.info("b")).data?.lastUsedAt, null);
  });

  it("a revoked or replaced key stops working", async () => {
    const keys = syncKeyTable(fakeDb().db);
    const first = await keys.create("a");
    const second = await keys.create("a");
    assert.equal((await keys.userFor(first.key)).userId, null);
    assert.equal((await keys.userFor(second.key)).userId, "a");
    await keys.revoke("a");
    assert.equal((await keys.userFor(second.key)).userId, null);
    assert.equal((await keys.info("a")).data, null);
  });
});

describe("bearerSyncKey", () => {
  it("reads only a whole, well-formed key", () => {
    const key = `lksync_${"a".repeat(43)}`;
    assert.equal(bearerSyncKey(request(`Bearer ${key}`)), key);
    const app = `lkapp_${"a".repeat(43)}`;
    assert.equal(bearerSyncKey(request(`Bearer ${app}`)), app);
    for (const header of [
      undefined,
      key,
      `Bearer ${key}x`,
      "Bearer ",
      `Basic ${key}`,
    ]) {
      assert.equal(bearerSyncKey(request(header)), null);
    }
  });
});
