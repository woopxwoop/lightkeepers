import assert from "node:assert/strict";
import { test } from "node:test";
import { crafted, craftSpares, type Chain } from "./crafting.ts";
import { random } from "./random.ts";

const chain = (...ranks: [held: number, needed: number][]): Chain =>
  ranks.map(([held, needed], i) => ({ id: `material/${i}`, held, needed }));

/** What is still missing at each rank, highest rank first. */
const missing = (ranks: Chain, counts: number[]) =>
  ranks.map(({ needed }, i) => Math.max(0, needed - counts[i]!)).reverse();

/** Every result of crafting one at a time from what is spare. */
function everyWay(ranks: Chain): number[][] {
  const seen = new Map<string, number[]>();
  const visit = (counts: number[]) => {
    const key = counts.join();
    if (seen.has(key)) return;
    seen.set(key, counts);
    for (let i = 0; i + 1 < counts.length; i++) {
      if (counts[i]! - 3 < ranks[i]!.needed) continue;
      visit(counts.with(i, counts[i]! - 3).with(i + 1, counts[i + 1]! + 1));
    }
  };
  visit(ranks.map(({ held }) => held));
  return [...seen.values()];
}

test("spares go all the way up", () => {
  assert.deepEqual(craftSpares(chain([47, 0], [31, 0], [8, 50])), [5, 0, 23]);
  assert.deepEqual(craftSpares(chain([20, 5], [16, 14], [9, 14], [2, 6])), [8, 14, 11, 2]);
});

test("a needed rank is never used up, even when that would leave less to farm", () => {
  assert.deepEqual(craftSpares(chain([12, 10], [0, 1])), [12, 0]);
});

test("crafting spares leaves the least missing, with the fewest used", () => {
  for (let seed = 0; seed < 3000; seed++) {
    const pick = random(seed);
    const ranks = chain(
      ...Array.from({ length: 2 + pick(3) }, () => [pick(16), pick(3) ? pick(9) : 0] as [number, number]),
    );
    const counts = craftSpares(ranks);
    const ways = everyWay(ranks);
    const label = `seed ${seed}: ${JSON.stringify(ranks)}`;
    assert.ok(ways.some((way) => way.join() === counts.join()), `${label}: can't be crafted`);
    const left = missing(ranks, counts);
    const total = (list: number[]) => list.reduce((sum, n) => sum + n, 0);
    for (const way of ways) {
      const other = missing(ranks, way);
      assert.ok(left.every((n, i) => n <= other[i]!), `${label}: ${way} misses less`);
      // Each craft takes 3 and gives 1, so a higher total means fewer crafts.
      if (other.join() === left.join()) assert.ok(total(counts) >= total(way), `${label}: wasteful`);
    }
  }
});

test("only the counts of materials that craft change", () => {
  const row = (id: string, held: number, needed: number) => ({ id, name: id, icon: null, held, needed });
  const groups = [
    { kind: "domain", name: "D", days: null, rows: [row("material/1", 1, 4), row("mora", 5, 9)] },
  ];
  const [group] = crafted(groups, [chain([7, 0], [1, 4])]);
  assert.deepEqual(group!.rows, [row("material/1", 3, 4), row("mora", 5, 9)]);
  assert.equal(groups[0]!.rows[0]!.held, 1);
});
