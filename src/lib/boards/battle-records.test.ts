import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BattleChroniclePayload } from "#lib/boards/battle-chronicle.js";
import {
  battleRecords,
  ownedForRecord,
  type BattleRecord,
} from "#lib/boards/battle-records.js";

const closes = "2026-12-15T04:00:00.000Z";
const season = (scheduleId: string) => ({
  scheduleId,
  closes,
  difficulty: 5,
  bosses: [{ monsterId: 1, enemy: "Boss", team: [11, 12] }],
});
const payload = (...ids: string[]): BattleChroniclePayload => ({
  server: "os_usa",
  refreshedAt: closes,
  ownedCharacterIds: [11, 12, 13],
  abyss: {
    mode: "abyss",
    seasons: [{ scheduleId: "126", closes, floors: [] }],
  },
  theater: {
    mode: "theater",
    seasons: [
      { scheduleId: "32", closes, difficultyId: 5, stellas: 0, fights: [] },
    ],
  },
  stygian: { mode: "stygian", seasons: ids.map(season) },
});

describe("battleRecords", () => {
  it("makes one record per season, with its id outside the record", () => {
    const records = battleRecords(payload("2", "1"));
    assert.deepEqual(
      records.map((r) => `${r.server} ${r.mode} ${r.scheduleId}`),
      [
        "os_usa abyss 126",
        "os_usa theater 32",
        "os_usa stygian 2",
        "os_usa stygian 1",
      ],
    );
    assert.deepEqual(records[2]!.record, {
      closes,
      difficulty: 5,
      bosses: [{ monsterId: 1, enemy: "Boss", team: [11, 12] }],
    });
  });

  it("refuses a season that appears twice", () => {
    assert.throws(() => battleRecords(payload("1", "1")), /twice/);
  });
});

describe("ownedForRecord", () => {
  const day = 24 * 60 * 60 * 1000;
  const after = (ms: number) => new Date(Date.parse(closes) + ms).toISOString();
  const [, theater, stygian] = battleRecords(payload("1")) as [
    BattleRecord,
    BattleRecord,
    BattleRecord,
  ];
  const owned = (over: Partial<Parameters<typeof ownedForRecord>[0]>) =>
    ownedForRecord({
      battle: stygian,
      owned: [11, 12, 13],
      refreshedAt: after(7 * day),
      stored: null,
      ...over,
    });

  it("takes the refresh's list until 7 days after the season closes", () => {
    assert.deepEqual(owned({}), [11, 12, 13]);
    assert.equal(owned({ refreshedAt: after(7 * day + 1) }), null);
  });

  it("keeps an earlier list when the new one is too late or doesn't fit", () => {
    const stored = [11, 12];
    assert.deepEqual(owned({ stored, refreshedAt: after(30 * day) }), stored);
    assert.deepEqual(owned({ stored, owned: [11] }), stored);
    assert.deepEqual(owned({ stored }), [11, 12, 13]);
  });

  it("stores nothing when a character used isn't owned", () => {
    assert.equal(owned({ owned: [11] }), null);
    assert.equal(owned({ owned: [13], stored: [12] }), null);
  });

  it("never stores a list for Theater", () => {
    assert.equal(owned({ battle: theater, stored: [11] }), null);
  });
});
