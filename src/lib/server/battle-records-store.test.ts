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
  owned_character_ids: owned,
});

function fakePool(saved: unknown[], used: number[] = []) {
  const log: string[] = [];
  let written: { owned_character_ids: number[] | null }[] = [];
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
                characters: used,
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

it("replaces a season at the limit but adds none", async () => {
  const full = Array.from({ length: MAX_RECORDS }, (_, i) => savedRow(i + 1));
  const pool = fakePool(full);
  await writeBattleRecords(pool, input([season("1")]));
  assert.equal(pool.written().length, 1);

  const refused = fakePool(full);
  await assert.rejects(
    writeBattleRecords(refused, input([season("9999")])),
    (err: { status?: number }) => err.status === 400,
  );
  assert.deepEqual(refused.written(), []);
  assert.deepEqual(refused.log.slice(-2), ["ROLLBACK", "release"]);
});
