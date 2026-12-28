/**
 * Import, merge and pity against a made-up account whose full history is known.
 *
 * - Reading the same pulls again, in any order or split, changes nothing.
 * - Two UIDs never mix, even when their pull IDs are the same.
 * - No read removes or changes a saved pull, and a refused one changes nothing.
 * - A count marked exact equals the count over the full history. Any other is
 *   no higher than it. It is exact whenever the reads leave no doubt.
 * - Reads that disagree about which pulls exist are not trusted for an exact count.
 * - One record from another UID refuses everything.
 *
 * Every read goes through UIGF text. The oracle walks the full history one
 * pull at a time and shares no code with the merge or the counting.
 *
 * Replay: `FUZZ_SEED=<seed> pnpm exec tsx --test src/lib/pulls/pulls.fuzz.test.ts`.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prng } from "../testing/prng.ts";
import { bannerPity } from "./pity.ts";
import type { Pull, PullBatch, WishBanner } from "./pull.ts";
import {
  completeRanges,
  emptyPullHistory,
  mergePulls,
  type PullHistory,
} from "./pull-history.ts";
import { parseUigfText } from "./uigf-import.ts";

const RUNS = Number(process.env.FUZZ_RUNS ?? 500);
const SEEDS = process.env.FUZZ_SEED
  ? [Number(process.env.FUZZ_SEED)]
  : Array.from({ length: RUNS }, (_, i) => i + 1);

type Rng = ReturnType<typeof prng>;
const BANNERS: WishBanner[] = ["100", "200", "301", "302", "500"];
const UIDS = ["600000001", "700000002", "1800000003"];
const ZONE: Record<string, number> = {
  "600000001": -5,
  "700000002": 1,
  "1800000003": 8,
};
const FIVE_STARS = ["10000016", "10000042", "10000089", "11501", "11509", ""];

/** Everything an account ever pulled. A day's IDs differ only in digits a number would round away. */
function fullHistory(rng: Rng): Pull[] {
  let count = 0;
  let ms = Date.UTC(2021, 1, 10);
  return Array.from({ length: 10 + rng.int(80) }, (): Pull => {
    count += 1 + rng.int(3);
    ms += rng.int(3) * 7_200_000;
    const day = Math.floor(ms / 86_400_000) * 86_400;
    const rank = rng.int(6) === 0 ? 5 : rng.int(5) === 0 ? 4 : 3;
    return {
      id: String(BigInt(day) * 1_000_000_000n + BigInt(count)),
      banner: BANNERS[rng.int(5)],
      itemId: rank === 5 ? FIVE_STARS[rng.int(6)] : `11${rank}01`,
      rank,
      time: new Date(ms).toISOString().slice(0, 19).replace("T", " "),
    };
  });
}

function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Stretches of the full history, some overlapping, some with holes between. */
function randomReads(rng: Rng, full: readonly Pull[]): Pull[][] {
  return Array.from({ length: 1 + rng.int(5) }, () => {
    const from = rng.int(full.length);
    return full.slice(from, from + 1 + rng.int(full.length));
  });
}

/** Drop some pulls, as a tracker that missed them would. */
function withHoles(rng: Rng, read: Pull[]): Pull[] {
  const kept = read.filter(() => rng.int(15) > 0);
  return kept.length > 0 ? kept : read;
}

function hoursLater(time: string, hours: number): string {
  const ms = Date.parse(`${time.replace(" ", "T")}Z`) + hours * 3_600_000;
  return new Date(ms).toISOString().slice(0, 19).replace("T", " ");
}

/** Write reads as a tracker would: old or new layout, in any order. */
function toUigf(rng: Rng, accounts: PullBatch[]): string {
  const list = (pulls: Pull[]) =>
    shuffle(rng, pulls).map((pull) => ({
      uigf_gacha_type: pull.banner,
      gacha_type: pull.banner === "301" && rng.int(2) ? "400" : pull.banner,
      item_id: pull.itemId,
      rank_type: String(pull.rank),
      time: pull.time,
      id: pull.id,
    }));
  if (accounts.length === 1 && rng.int(2)) {
    const [{ uid, pulls }] = accounts;
    return JSON.stringify({
      info: { uid, uigf_version: "v3.0" },
      list: list(pulls),
    });
  }
  return JSON.stringify({
    info: { version: "v4.1" },
    hk4e: accounts.map(({ uid, pulls }) => ({
      uid,
      timezone: ZONE[uid],
      list: list(pulls),
    })),
  });
}

function freeze(history: PullHistory): PullHistory {
  [...history.pulls, ...history.reads].forEach((o) => Object.freeze(o));
  Object.freeze(history.pulls);
  Object.freeze(history.reads);
  return Object.freeze(history);
}

/** Import files one after another, checking after each that nothing saved was lost. */
function importAll(
  files: string[],
  start: Record<string, PullHistory> = {},
): Record<string, PullHistory> {
  const saved = { ...start };
  for (const file of files) {
    const parsed = parseUigfText(file);
    assert.ok(parsed.ok, JSON.stringify(parsed));
    for (const batch of parsed.accounts) {
      const before = saved[batch.uid] ?? freeze(emptyPullHistory(batch.uid));
      const result = mergePulls(before, batch);
      assert.ok(result.ok, JSON.stringify(result));
      const after = new Map(result.history.pulls.map((p) => [p.id, p]));
      for (const pull of before.pulls) {
        assert.deepEqual(after.get(pull.id), pull, "a saved pull changed");
      }
      assert.equal(result.added, after.size - before.pulls.length);
      saved[batch.uid] = freeze(result.history);
    }
  }
  return saved;
}

const files = (rng: Rng, uid: string, reads: Pull[][]) =>
  reads.map((pulls) => toUigf(rng, [{ uid, pulls }]));

function eachSeed(run: (rng: Rng) => void) {
  for (const seed of SEEDS) {
    try {
      run(prng(seed));
    } catch (error) {
      throw new Error(`seed ${seed}: ${String(error)}`, { cause: error });
    }
  }
}

describe("pulls on random histories", () => {
  it("gives the same history for any order, repeat or split", () => {
    eachSeed((rng) => {
      const uid = UIDS[rng.int(3)];
      const full = fullHistory(rng);
      const reads = randomReads(rng, full);
      const once = importAll(files(rng, uid, reads));

      const ids = new Set(reads.flat().map((p) => p.id));
      assert.deepEqual(
        once[uid].pulls,
        full.filter((p) => ids.has(p.id)),
      );

      const repeated = shuffle(rng, [...reads, ...reads]);
      assert.deepEqual(importAll(files(rng, uid, repeated)), once);

      // Cut in two, with the last pull of each banner repeated.
      const pieces = reads.flatMap((read) => {
        const cut = 1 + rng.int(read.length);
        const head = read.slice(0, cut);
        const seam = BANNERS.flatMap(
          (banner) => head.findLast((p) => p.banner === banner) ?? [],
        );
        return [head, [...seam, ...read.slice(cut)]];
      });
      const shown = (history: PullHistory) => ({
        pulls: history.pulls,
        ranges: BANNERS.map((banner) => completeRanges(history, banner)),
      });
      const cut = files(rng, uid, shuffle(rng, pieces));
      assert.deepEqual(shown(importAll(cut)[uid]), shown(once[uid]));
      assert.deepEqual(shown(importAll(cut, once)[uid]), shown(once[uid]));
    });
  });

  it("gives the same history for any order when trackers differ", () => {
    eachSeed((rng) => {
      const uid = UIDS[rng.int(3)];
      // Some trackers miss pulls, leave items blank or write times in the wrong zone.
      const batches = randomReads(rng, fullHistory(rng)).map((read) => ({
        uid,
        pulls: withHoles(rng, read).map((pull) => ({
          ...pull,
          itemId: rng.int(3) ? pull.itemId : "",
          time: rng.int(3) ? pull.time : hoursLater(pull.time, rng.int(25)),
        })),
      }));
      const merged = (order: PullBatch[]) =>
        order.reduce((history, batch) => {
          const result = mergePulls(history, batch);
          assert.ok(result.ok);
          return freeze(result.history);
        }, emptyPullHistory(uid));
      const history = merged(batches);
      assert.deepEqual(merged(shuffle(rng, [...batches, ...batches])), history);
      for (const { id, itemId } of batches.flatMap((batch) => batch.pulls)) {
        if (!itemId) continue;
        assert.equal(history.pulls.find((p) => p.id === id)?.itemId, itemId);
      }
    });
  });

  it("loses nothing by dropping reads", () => {
    eachSeed((rng) => {
      const uid = UIDS[rng.int(3)];
      let history = emptyPullHistory(uid);
      const all: PullHistory["reads"][number][] = [];
      for (const read of randomReads(rng, fullHistory(rng))) {
        const batch = { uid, pulls: withHoles(rng, read) };
        // On its own, a read keeps what it claimed.
        const alone = mergePulls(emptyPullHistory(uid), batch);
        const result = mergePulls(history, batch);
        assert.ok(alone.ok && result.ok);
        all.push(...alone.history.reads);
        history = result.history;
        const sorted = [...all].sort((a, b) =>
          Number(BigInt(a.first) - BigInt(b.first)),
        );
        for (const banner of BANNERS) {
          assert.deepEqual(
            bannerPity(history, banner),
            bannerPity({ ...history, reads: sorted }, banner),
          );
        }
      }
    });
  });

  it("matches a slow count over the full history", () => compareCounts(false));
  it("trusts no exact count to reads that disagree", () => compareCounts(true));

  /** With holes, the full history is every pull some read saw. */
  function compareCounts(holes: boolean) {
    let exact = 0;
    let atLeast = 0;
    eachSeed((rng) => {
      const uid = UIDS[rng.int(3)];
      const full = fullHistory(rng);
      const honest = randomReads(rng, full);
      const reads = holes ? honest.map((r) => withHoles(rng, r)) : honest;
      const history = importAll(files(rng, uid, reads))[uid];
      const readIds = reads.map((read) => new Set(read.map((p) => p.id)));
      const known = new Set(readIds.flatMap((ids) => [...ids]));

      for (const banner of BANNERS) {
        const pulled = full.filter((p) => p.banner === banner);
        const seen = pulled.filter((p) => known.has(p.id));
        const truth = holes ? seen : pulled;
        /** Reads that lack nothing another read saw between their own ends. */
        const agreed = readIds.filter((ids) => {
          const from = seen.findIndex((p) => ids.has(p.id));
          const to = seen.findLastIndex((p) => ids.has(p.id));
          return seen.slice(from, to + 1).every((p) => ids.has(p.id));
        });
        const result = bannerPity(history, banner);
        if (seen.length === 0) {
          assert.equal(result, null);
          continue;
        }
        assert.ok(result);

        /** Walk back from `end` to the previous 5-star, noting any step no single read covers. */
        const slow = (end: number) => {
          let count = 0;
          let proven = true;
          let certain = 0;
          let i = end;
          for (; i >= 0; i--) {
            if (i < end) {
              const link = agreed.some(
                (ids) => ids.has(truth[i].id) && ids.has(truth[i + 1].id),
              );
              if (!link) proven = false;
            }
            if (i < end && truth[i].rank === 5) break;
            count += 1;
            if (proven) certain += 1;
          }
          return { count, certain, exact: proven && i >= 0 };
        };
        const check = (
          got: { count: number; exact: boolean },
          want: ReturnType<typeof slow>,
        ) => {
          assert.equal(got.exact, want.exact);
          assert.equal(got.count, want.exact ? want.count : want.certain);
          assert.ok(got.count <= want.count);
          if (got.exact) exact += 1;
          else atLeast += 1;
        };

        const fives = seen.filter((p) => p.rank === 5).reverse();
        assert.deepEqual(
          result.fiveStars.map((f) => f.pull),
          fives,
        );
        result.fiveStars.forEach((five) =>
          check(five.pity, slow(truth.findIndex((p) => p.id === five.pull.id))),
        );

        const newest = truth.findIndex((p) => p.id === seen.at(-1)?.id);
        if (truth[newest].rank === 5) {
          assert.deepEqual(result.since, { count: 0, exact: true });
        } else {
          check(result.since, slow(newest));
        }

        if (banner === "301") {
          // Only a 5-star with no doubt after it can settle the guarantee.
          const settled =
            truth[newest].rank === 5 || slow(newest).exact
              ? fives[0].itemId
              : "";
          if (settled === "10000016") {
            assert.equal(result.guarantee, "guaranteed");
          } else if (settled === "10000089") {
            assert.equal(result.guarantee, "not-guaranteed");
          } else if (settled !== "10000042") {
            assert.equal(result.guarantee, "unknown");
          }
        }
      }
    });
    if (SEEDS.length > 100) {
      const enough = SEEDS.length;
      assert.ok(exact > enough && atLeast > enough, `${exact} / ${atLeast}`);
    }
  }

  it("never mixes two UIDs", () => {
    eachSeed((rng) => {
      const [a, b] = shuffle(rng, UIDS);
      // Same IDs, different pulls.
      const forA = fullHistory(rng);
      const forB = fullHistory(rng)
        .slice(0, forA.length)
        .map((p, i) => ({ ...p, id: forA[i].id, time: forA[i].time }));
      const both = importAll([
        toUigf(rng, [
          { uid: a, pulls: forA },
          { uid: b, pulls: forB },
        ]),
      ]);
      assert.deepEqual(both, {
        ...importAll(files(rng, a, [forA])),
        ...importAll(files(rng, b, [forB])),
      });

      assert.deepEqual(mergePulls(both[a], { uid: b, pulls: forB }), {
        ok: false,
        reason: "other-account",
      });
    });
  });

  it("refuses everything over one record of another UID", () => {
    eachSeed((rng) => {
      const [a, b] = shuffle(rng, UIDS);
      const document = JSON.parse(
        toUigf(rng, [{ uid: a, pulls: fullHistory(rng) }]),
      ) as { list?: object[]; hk4e?: { list: object[] }[] };
      const list = document.list ?? document.hk4e?.[0].list ?? [];
      list.forEach((item) => Object.assign(item, { uid: a }));
      assert.equal(parseUigfText(JSON.stringify(document)).ok, true);
      Object.assign(list[rng.int(list.length)], { uid: b });
      assert.equal(parseUigfText(JSON.stringify(document)).ok, false);
    });
  });
});
