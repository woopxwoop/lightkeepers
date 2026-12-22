import assert from "node:assert/strict";
import { it } from "node:test";
import type { BattleRecord } from "#lib/boards/battle-records.js";
import {
  MAX_RECORDS,
  writeBattleRecords,
} from "#lib/server/battle-records-store.js";

const season = (scheduleId: string): BattleRecord => ({
  server: "os_usa",
  mode: "stygian",
  scheduleId,
  record: {
    closes: "2026-12-10T00:00:00.000Z",
    difficulty: 5,
    bosses: [{ monsterId: 1, enemy: "Boss", team: [11] }],
  },
});
const savedRow = (id: number, owned: number[] | null = null) => ({
  server: "os_usa",
  mode: "stygian",
  // `pg` returns bigint as text.
  schedule_id: String(id),
  record: {},
  owned_character_ids: owned,
  owned_read_at: null as Date | null,
});

function fakePool(saved: unknown[], used: number[] = []) {
  const log: string[] = [];
  let written: {
    owned_character_ids: number[] | null;
    owned_read_at: string | null;
  }[] = [];
  return {
    log,
    written: () => written,
    connect: async () => ({
      async query(text: string, values?: unknown[]) {
        const sql = text.trim();
        log.push(sql.split(/\s+/).slice(0, 2).join(" "));
        if (sql.startsWith("INSERT")) written = JSON.parse(String(values![1]));
        if (sql.includes("array_agg"))
          return {
            rows: [
              {
                server: "os_usa",
                mode: "stygian",
                schedule_id: "1",
                characters: used.map(String),
              },
            ],
          };
        if (sql.includes("FROM public.user_battle_records"))
          return { rows: saved };
        return { rows: [] };
      },
      release: () => log.push("release"),
    }),
  };
}

const input = (records: BattleRecord[], refreshedAt = "2026-12-09") => ({
  userId: "u1",
  records,
  owned: [11, 12],
  refreshedAt,
});

it("locks the account before reading what it will replace", async () => {
  const pool = fakePool([]);
  await writeBattleRecords(pool, input([season("1")]));
  assert.deepEqual(pool.log, [
    "BEGIN",
    "SET LOCAL",
    "SELECT pg_advisory_xact_lock(hashtextextended('battle-records:'",
    "SELECT server,",
    "SELECT server,",
    "INSERT INTO",
    "COMMIT",
    "release",
  ]);
  assert.deepEqual(pool.written()[0]!.owned_character_ids, [11, 12]);
});

it("keeps the stored owned list once the season is long over", async () => {
  const pool = fakePool([savedRow(1, [11, 99])]);
  await writeBattleRecords(pool, input([season("1")], "2026-12-30"));
  assert.deepEqual(pool.written()[0]!.owned_character_ids, [11, 99]);
});

it("keeps a stored list the season's saved teams need", async () => {
  const pool = fakePool([savedRow(1, [11, 12, 13])], [13]);
  await writeBattleRecords(pool, input([season("1")]));
  assert.deepEqual(pool.written()[0]!.owned_character_ids, [11, 12, 13]);
});

it("keeps a list read after this refresh", async () => {
  const newer = {
    ...savedRow(1, [11, 99]),
    owned_read_at: new Date("2026-12-09T12:00Z"),
  };
  const pool = fakePool([newer]);
  await writeBattleRecords(pool, input([season("1")]));
  const [row] = pool.written();
  assert.deepEqual(row!.owned_character_ids, [11, 99]);
  assert.equal(row!.owned_read_at, "2026-12-09T12:00:00.000Z");
});

it("replaces a season at the limit but adds none", async () => {
  const full = Array.from({ length: MAX_RECORDS }, (_, i) => savedRow(i + 1));
  const pool = fakePool(full);
  await writeBattleRecords(pool, input([season("1")]));
  assert.equal(pool.written().length, 1);

  // Team uploads can take an account past it.
  const past = fakePool([...full, savedRow(MAX_RECORDS + 1)]);
  await writeBattleRecords(past, input([season("1")]));
  assert.equal(past.written().length, 1);

  const refused = fakePool(full);
  await assert.rejects(
    writeBattleRecords(refused, input([season("9999")])),
    (err: { status?: number }) => err.status === 400,
  );
  assert.deepEqual(refused.written(), []);
  assert.deepEqual(refused.log.slice(-2), ["ROLLBACK", "release"]);
});
