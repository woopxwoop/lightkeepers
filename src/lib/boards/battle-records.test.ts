import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prng } from "#lib/testing/prng.js";
import { ownedForSeason, type OwnedList } from "#lib/boards/battle-records.js";

const closes = "2026-12-15T04:00:00.000Z";

describe("ownedForSeason", () => {
  const day = 24 * 60 * 60 * 1000;
  const after = (ms: number) => new Date(Date.parse(closes) + ms).toISOString();
  const at = (characters: number[], readAt: string | null = null) => ({
    characters,
    readAt,
  });
  const owned = (over: Partial<Parameters<typeof ownedForSeason>[0]>) =>
    ownedForSeason({
      used: [11, 12],
      closes,
      owned: [11, 12, 13],
      readAt: after(-1),
      stored: null,
      ...over,
    })?.characters ?? null;

  it("takes a list until the season closes", () => {
    assert.deepEqual(owned({}), [11, 12, 13]);
    assert.equal(owned({ readAt: after(0) }), null);
  });

  it("keeps an earlier list when the new one is too late or doesn't fit", () => {
    const stored = at([11, 12]);
    assert.deepEqual(owned({ stored, readAt: after(30 * day) }), [11, 12]);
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
      const [expected = null] = reads
        .filter((r) => r.readAt < closes)
        .filter((r) => !used.some((id) => !r.characters.includes(id)))
        .sort((a, b) => b.readAt.localeCompare(a.readAt));

      let stored: OwnedList | null = null;
      for (const { characters, readAt } of reads)
        stored = ownedForSeason({
          used,
          closes,
          owned: characters,
          readAt,
          stored,
        });
      assert.deepEqual(stored, expected, `seed ${seed}`);
    }
  });
});
