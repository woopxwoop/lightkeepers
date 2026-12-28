/**
 * Pulls without IDs (paimon.moe) joined with pulls that have them, against a
 * made-up account whose full history is known. Ten-pulls share one second and
 * often hold an item twice.
 *
 * - Every pull some file held is saved once, in the right place, with its real
 *   ID if any file had one. The order of the files and repeats don't matter.
 * - A count marked exact equals the full history's, and any other is no higher.
 * - The same with files that miss pulls: exact means all that any file held.
 * - A file cut inside a ten-pull is refused, or breaks neither rule.
 * - Another account's file is refused.
 *
 * Replay: `FUZZ_SEED=<seed> pnpm exec tsx --test src/lib/pulls/made-up-ids.fuzz.test.ts`.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prng } from "../testing/prng.ts";
import { isMadeUpId, withMadeUpIds } from "./made-up-id.ts";
import { bannerPity } from "./pity.ts";
import {
  emptyPullHistory,
  mergePulls,
  type PullHistory,
} from "./pull-history.ts";
import { bannerPulls } from "./pull-order.ts";
import type { Pull, WishBanner } from "./pull.ts";

const RUNS = Number(process.env.FUZZ_RUNS ?? 500);
const SEEDS = process.env.FUZZ_SEED
  ? [Number(process.env.FUZZ_SEED)]
  : Array.from({ length: RUNS }, (_, i) => i + 1);
type Rng = ReturnType<typeof prng>;
const UID = "600000001";
const BANNERS: WishBanner[] = ["200", "301"];

function eachSeed(run: (rng: Rng) => void) {
  for (const seed of SEEDS) {
    try {
      run(prng(seed));
    } catch (error) {
      throw new Error(`seed ${seed}: ${String(error)}`, { cause: error });
    }
  }
}

/** Single and ten-pulls. A few items, so that they repeat. */
function fullHistory(rng: Rng): Pull[] {
  const out: Pull[] = [];
  let ms = Date.UTC(2026, 0, 1);
  const wishes = 3 + rng.int(14);
  for (let wish = 0; wish < wishes; wish++) {
    ms += (1 + rng.int(100_000)) * 1000;
    const banner = BANNERS[rng.int(2)];
    const size = rng.int(2) ? 10 : 1;
    for (let i = 0; i < size; i++) {
      const rank = rng.int(8) === 0 ? 5 : 3;
      out.push({
        id: String(BigInt(ms / 1000) * 1_000_000_000n + BigInt(out.length)),
        banner,
        itemId: `1${rank}00${rng.int(3)}`,
        rank,
        time: new Date(ms).toISOString().slice(0, 19).replace("T", " "),
      });
    }
  }
  return out;
}

type Read = { pulls: Pull[]; real: boolean };

/** Whole seconds, unless `cut`. */
function randomReads(rng: Rng, full: readonly Pull[], cut = false): Read[] {
  const times = [...new Set(full.map((pull) => pull.time))];
  return Array.from({ length: 1 + rng.int(5) }, () => {
    const real = rng.int(2) === 0;
    if (cut) {
      const from = rng.int(full.length);
      return { real, pulls: full.slice(from, from + 1 + rng.int(full.length)) };
    }
    const from = rng.int(times.length);
    const span = new Set(
      times.slice(from, from + 1 + rng.int(times.length - from)),
    );
    return { real, pulls: full.filter((pull) => span.has(pull.time)) };
  });
}

function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const keyed = items.map((item) => ({ item, key: rng.next() }));
  return keyed.sort((a, b) => a.key - b.key).map(({ item }) => item);
}

const batchOf = ({ pulls, real }: Read) => ({
  uid: UID,
  pulls: real ? pulls : withMadeUpIds(pulls),
});

/** Item by item, whichever kind of ID they have. */
const tally = (pulls: readonly Pull[]) => {
  const counts = new Map<string, number>();
  for (const { banner, time, itemId } of pulls) {
    const key = `${banner} ${time} ${itemId}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
};

function step(before: PullHistory, read: Read): PullHistory | null {
  const copy = structuredClone(before);
  const result = mergePulls(before, batchOf(read));
  assert.deepEqual(before, copy, "changed its input");
  if (!result.ok) return null;
  const after = result.history;
  assert.equal(result.added, after.pulls.length - before.pulls.length);
  const counts = tally(after.pulls);
  for (const [key, count] of tally(before.pulls)) {
    assert.ok((counts.get(key) ?? 0) >= count, "lost a pull");
  }
  const ids = new Set(after.pulls.map((pull) => pull.id));
  assert.equal(ids.size, after.pulls.length, "two pulls share an ID");
  for (const { id } of before.pulls) {
    assert.ok(isMadeUpId(id) || ids.has(id), "lost a real ID");
  }
  return after;
}

function importAll(reads: readonly Read[]): PullHistory {
  return reads.reduce((history, read) => {
    const after = step(history, read);
    assert.ok(after, "refused");
    return after;
  }, emptyPullHistory(UID));
}

/** Pity by walking the whole history. */
function slowPity(full: readonly Pull[], banner: WishBanner) {
  const counts: number[] = [];
  let since = 0;
  for (const pull of full.filter((p) => p.banner === banner)) {
    since += 1;
    if (pull.rank < 5) continue;
    counts.push(since);
    since = 0;
  }
  return { counts, since };
}

const seen = { exact: 0, atLeast: 0 };

/** Check every count, for a history that holds all of `held`. */
function checkCounts(
  history: PullHistory,
  full: readonly Pull[],
  held: ReadonlySet<Pull>,
) {
  for (const banner of BANNERS) {
    const result = bannerPity(history, banner);
    const mine = full.filter((pull) => pull.banner === banner);
    const known = mine.filter((pull) => held.has(pull));
    if (known.length === 0) {
      assert.equal(result, null);
      continue;
    }
    assert.ok(result);
    const truth = slowPity(full, banner);
    const fives = mine.filter((pull) => pull.rank === 5);
    const wanted = fives.flatMap((five, i) =>
      held.has(five) ? truth.counts[i] : [],
    );
    const got = [...result.fiveStars].reverse();
    assert.equal(got.length, wanted.length);
    got.forEach(({ pity }, i) => {
      if (pity.exact) assert.equal(pity.count, wanted[i]);
      else assert.ok(pity.count <= wanted[i], "too high");
      seen[pity.exact ? "exact" : "atLeast"] += 1;
    });
    // The newest saved pull may not be the newest there is.
    const newest = mine.indexOf(known.at(-1)!);
    const { since } = slowPity(mine.slice(0, newest + 1), banner);
    if (result.since.exact) assert.equal(result.since.count, since);
    else assert.ok(result.since.count <= since, "too high");
  }
}

describe("pulls without IDs", () => {
  it("saves every pull once, in its place, whatever the order", () => {
    eachSeed((rng) => {
      const full = fullHistory(rng);
      const reads = randomReads(rng, full);
      const held = new Set(reads.flatMap((read) => read.pulls));
      const withId = new Set(
        reads.filter((read) => read.real).flatMap((read) => read.pulls),
      );
      const first = importAll(reads);
      for (const banner of BANNERS) {
        assert.deepEqual(
          bannerPulls(first.pulls, banner).map((pull) => ({
            ...pull,
            id: isMadeUpId(pull.id) ? "" : pull.id,
          })),
          full
            .filter((pull) => pull.banner === banner && held.has(pull))
            .map((pull) => ({ ...pull, id: withId.has(pull) ? pull.id : "" })),
        );
      }
      assert.deepEqual(
        importAll(shuffle(rng, [...reads, ...reads])).pulls,
        first.pulls,
      );
    });
  });

  it("never shows a wrong count as exact, or a minimum that is too high", () => {
    eachSeed((rng) => {
      const full = fullHistory(rng);
      const reads = randomReads(rng, full);
      const held = new Set(reads.flatMap((read) => read.pulls));
      const history = importAll(reads);
      checkCounts(history, full, held);
      // One file with everything settles every count but each banner's first.
      const whole = importAll([
        ...reads,
        { real: rng.int(2) === 0, pulls: full },
      ]);
      for (const banner of BANNERS) {
        const fives = bannerPity(whole, banner)?.fiveStars ?? [];
        assert.ok(fives.slice(0, -1).every(({ pity }) => pity.exact));
      }
    });
    if (SEEDS.length > 100) {
      assert.ok(seen.exact > 100 && seen.atLeast > 100, JSON.stringify(seen));
    }
  });

  it("refuses a file cut inside a ten-pull, or still counts right", () => {
    let taken = 0;
    eachSeed((rng) => {
      const full = fullHistory(rng);
      let history = emptyPullHistory(UID);
      for (const read of randomReads(rng, full, true)) {
        const after = step(history, read);
        if (!after) continue;
        taken += 1;
        history = after;
      }
      for (const banner of BANNERS) {
        const { counts } = slowPity(full, banner);
        const fives = full.filter((p) => p.banner === banner && p.rank === 5);
        for (const { pull, pity } of bannerPity(history, banner)?.fiveStars ??
          []) {
          if (!pity.exact) continue;
          // Copies of a 5-star in one ten-pull look the same on the page.
          const could = fives.flatMap((five, i) =>
            five.time === pull.time && five.itemId === pull.itemId
              ? counts[i]
              : [],
          );
          assert.ok(could.includes(pity.count), "wrong");
        }
      }
    });
    assert.ok(taken >= SEEDS.length);
  });

  it("doesn't join two files that only meet inside a ten-pull", () => {
    const pull = (n: number, time: string, rank: 3 | 5): Pull => ({
      id: String(1_767_225_600_000_000_000n + BigInt(n)),
      banner: "301",
      itemId: `1${rank}001`,
      rank,
      time: `2026-01-01 00:00:0${time}`,
    });
    const [five, one, two, next] = [
      pull(1, "0", 5),
      pull(2, "1", 3),
      pull(3, "1", 3),
      pull(4, "2", 5),
    ];
    // Each holds another half of a double, and they look the same.
    const history = importAll([
      { real: true, pulls: [five, one] },
      { real: false, pulls: [two, next] },
    ]);
    assert.equal(bannerPity(history, "301")?.fiveStars[0].pity.exact, false);
  });

  it("refuses two parts of a ten-pull that share items in another order", () => {
    const [f0, a1, f1, a2] = ([5, 3, 5, 3] as const).map((rank, n): Pull => ({
      id: String(1_767_225_600_000_000_000n + BigInt(n)),
      banner: "301",
      itemId: ["15001", "13001", "15002", "13001"][n],
      rank,
      time: "2026-01-01 00:00:00",
    }));
    const reads = [
      { real: false, pulls: [f0, a1, f1] },
      { real: true, pulls: [f1, a2] },
      { real: false, pulls: [f1, a2] },
    ];
    for (const [first, second] of [
      [0, 1],
      [1, 0],
      [0, 2],
      [2, 0],
    ]) {
      assert.equal(step(importAll([reads[first]]), reads[second]), null);
    }
  });

  it("keeps the order when a tracker corrects a time", () => {
    eachSeed((rng) => {
      // Every item once, so that its place shows. Wishes a minute apart.
      const full = Array.from({ length: 3 }, (_, wish) =>
        Array.from({ length: 1 + rng.int(10) }, (_, i): Pull => ({
          id: String(1_767_225_600_000_000_000n + BigInt(wish * 10 + i)),
          banner: "301",
          itemId: String(13_000 + wish * 10 + i),
          rank: 3,
          time: `2026-01-01 00:0${wish}:30`,
        })),
      ).flat();
      const real = full.filter(() => rng.int(2) === 0);
      const corrected = real
        .filter(() => rng.int(2) === 0)
        .map((pull) => ({
          ...pull,
          time: pull.time.replace(/30$/, String(10 + rng.int(41))),
        }));
      let history = emptyPullHistory(UID);
      for (const read of [
        { real: false, pulls: full },
        { real: true, pulls: real },
        { real: true, pulls: corrected },
      ]) {
        const result = mergePulls(history, batchOf(read));
        assert.ok(result.ok);
        history = result.history;
      }
      assert.deepEqual(
        bannerPulls(history.pulls, "301").map((pull) => pull.itemId),
        full.map((pull) => pull.itemId),
      );
    });
  });

  it("takes a second with more pulls than anyone makes in no time", () => {
    const pulls = Array.from({ length: 40_000 }, (_, n): Pull => {
      const rank = n === 39_999 ? 5 : 3;
      return {
        id: String(1_767_225_600_000_000_000n + BigInt(n)),
        banner: "301",
        itemId: `1${rank}001`,
        rank,
        time: "2026-01-01 00:00:00",
      };
    });
    const saved = importAll([{ real: false, pulls }]);
    const start = performance.now();
    mergePulls(saved, batchOf({ real: false, pulls: pulls.toReversed() }));
    mergePulls(saved, batchOf({ real: true, pulls }));
    assert.ok(performance.now() - start < 2_000);
  });

  it("refuses made-up IDs that don't fit their pulls", () => {
    const pulls = fullHistory(prng(1)).slice(0, 5);
    const made = withMadeUpIds(pulls);
    const [first, second] = made;
    for (const bad of [
      [pulls[0], second],
      [first, { ...first, itemId: "11999" }],
      [{ ...first, id: `9${first.id.slice(1)}` }],
      [{ ...first, id: `${first.id.slice(0, 15)}302` }],
    ]) {
      const result = mergePulls(emptyPullHistory(UID), {
        uid: UID,
        pulls: bad,
      });
      assert.deepEqual(result, { ok: false, reason: "conflict" });
    }
  });

  it("trusts no exact count to files that miss pulls another has", () => {
    let taken = 0;
    eachSeed((rng) => {
      const full = fullHistory(rng);
      const held = new Set<Pull>();
      let history = emptyPullHistory(UID);
      for (const { real, pulls } of randomReads(rng, full)) {
        const times = [...new Set(pulls.map((pull) => pull.time))];
        const lost = new Set(times.filter(() => rng.int(8) === 0));
        const kept = pulls.filter((pull) => !lost.has(pull.time));
        if (kept.length === 0) continue;
        const after = step(history, { real, pulls: kept });
        if (!after) continue;
        taken += 1;
        history = after;
        kept.forEach((pull) => held.add(pull));
      }
      const known = full.filter((pull) => held.has(pull));
      checkCounts(history, known, held);
    });
    assert.ok(taken >= SEEDS.length);
  });

  it("refuses another account's file", () => {
    let refused = 0;
    eachSeed((rng) => {
      const mine = fullHistory(rng);
      const theirs = fullHistory(rng);
      const real = rng.int(2) === 0;
      const saved = importAll([{ real, pulls: mine }]);
      const inside = (pulls: Pull[], span: Pull[], banner: WishBanner) => {
        const times = span.filter((p) => p.banner === banner);
        return pulls.some(
          (p) =>
            p.banner === banner &&
            times[0]?.time < p.time &&
            p.time < times.at(-1)!.time,
        );
      };
      const clash = BANNERS.some(
        (b) => inside(mine, theirs, b) && inside(theirs, mine, b),
      );
      if (!clash) return;
      refused += 1;
      assert.equal(step(saved, { real: !real, pulls: theirs }), null);
      if (!real) {
        assert.equal(step(saved, { real: false, pulls: theirs }), null);
      }
    });
    if (SEEDS.length > 100) assert.ok(refused > 100, String(refused));
  });
});
