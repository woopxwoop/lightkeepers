import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BattleChroniclePayload } from "#lib/boards/battle-chronicle.js";
import { prng } from "#lib/testing/prng.js";
import {
  battleRecords,
  ownedForRecord,
  ownedForSeason,
  type BattleRecord,
  type OwnedList,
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
  const at = (characters: number[], readAt: string | null = null) => ({
    characters,
    readAt,
  });
  const owned = (over: Partial<Parameters<typeof ownedForRecord>[0]>) =>
    ownedForRecord({
      battle: stygian,
      owned: [11, 12, 13],
      refreshedAt: after(-1),
      stored: null,
      ...over,
    })?.characters ?? null;

  it("takes the refresh's list until the season closes", () => {
    assert.deepEqual(owned({}), [11, 12, 13]);
    assert.equal(owned({ refreshedAt: after(0) }), null);
  });

  it("keeps an earlier list when the new one is too late or doesn't fit", () => {
    const stored = at([11, 12]);
    assert.deepEqual(owned({ stored, refreshedAt: after(30 * day) }), [11, 12]);
    assert.deepEqual(owned({ stored, owned: [11] }), [11, 12]);
    assert.deepEqual(owned({ stored }), [11, 12, 13]);
  });

  it("stores nothing when a character used isn't owned", () => {
    assert.equal(owned({ owned: [11] }), null);
    assert.equal(owned({ owned: [13], stored: at([12]) }), null);
  });

  it("keeps the last fitting list read in the season, in any order (random)", () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const { int } = prng(seed);
      const some = () => [11, 12, 13, 14].filter(() => int(4) > 0);
      const used = [11, 12, 13, 14].filter(() => int(4) === 0);
      // Read times differ, and about a third are after the season.
      const reads = Array.from({ length: 1 + int(6) }, (_, i) => ({
        characters: some(),
        readAt: after((int(12) - 8) * day + i),
      }));
      // Half are imports, whose own team uses 11 and 12.
      const imported = int(2) === 0;
      const needed = imported ? [...used, 11, 12] : used;
      const [expected = null] = reads
        .filter((r) => r.readAt < closes)
        .filter((r) => !needed.some((id) => !r.characters.includes(id)))
        .sort((a, b) => b.readAt.localeCompare(a.readAt));

      let stored: OwnedList | null = null;
      for (const { characters, readAt } of reads)
        stored = imported
          ? ownedForRecord({
              battle: stygian,
              owned: characters,
              refreshedAt: readAt,
              stored,
              usedInTeams: used,
            })
          : ownedForSeason({ used, closes, owned: characters, readAt, stored });
      assert.deepEqual(stored, expected, `seed ${seed}`);
    }
  });

  it("never stores a list for Theater", () => {
    assert.equal(owned({ battle: theater, stored: at([11]) }), null);
  });
});
