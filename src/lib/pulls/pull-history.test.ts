import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Pull } from "./pull.ts";
import {
  completeRanges,
  emptyPullHistory,
  MAX_READS,
  mergePulls,
  type PullHistory,
} from "./pull-history.ts";

const UID = "600000001";
const pull = (id: number, over: Partial<Pull> = {}): Pull => ({
  id: String(id),
  banner: "301",
  itemId: "11301",
  rank: 3,
  time: "2026-01-02 03:04:05",
  ...over,
});
function merge(history: PullHistory, pulls: Pull[]) {
  const result = mergePulls(history, { uid: UID, pulls });
  assert.ok(result.ok, JSON.stringify(result));
  return result;
}
const start = () => emptyPullHistory(UID);
const spans = (history: PullHistory) =>
  (["301", "302"] as const).flatMap((banner) =>
    completeRanges(history, banner).map(
      (r) => `${banner}:${r.first}-${r.last}`,
    ),
  );

describe("mergePulls", () => {
  it("joins reads that overlap and keeps the rest apart", () => {
    let history = merge(start(), [pull(9), pull(10)]).history;
    history = merge(history, [pull(11), pull(12)]).history;
    assert.deepEqual(spans(history), ["301:9-10", "301:11-12"]);
    history = merge(history, [pull(10), pull(11)]).history;
    assert.deepEqual(spans(history), ["301:9-12"]);
    assert.deepEqual(
      history.pulls.map((p) => p.id),
      ["9", "10", "11", "12"],
    );
  });

  it("keeps ranges per banner", () => {
    const { history } = merge(start(), [
      pull(1),
      pull(2, { banner: "302" }),
      pull(3),
      pull(4, { banner: "302" }),
    ]);
    assert.deepEqual(spans(history), ["301:1-3", "302:2-4"]);
  });

  it("fills in an unknown item but never blanks a known one", () => {
    const known = merge(start(), [pull(1, { itemId: "" })]);
    const filled = merge(known.history, [pull(1)]).history;
    assert.equal(filled.pulls[0].itemId, "11301");
    const again = merge(filled, [pull(1, { itemId: "" })]).history;
    assert.equal(again.pulls[0].itemId, "11301");
  });

  it("refuses a read that disagrees about a pull", () => {
    const { history } = merge(start(), [pull(1)]);
    for (const over of [
      { banner: "302" },
      { itemId: "11302" },
      { rank: 4 },
      { time: "2026-01-03 03:04:06" },
    ] as Partial<Pull>[]) {
      const pulls = [pull(2), pull(1, over)];
      assert.deepEqual(mergePulls(history, { uid: UID, pulls }), {
        ok: false,
        reason: "conflict",
      });
    }
  });

  it("keeps the span of times given, and never lets it pass a day", () => {
    const at = (day: number) => pull(1, { time: `2026-01-0${day} 00:00:00` });
    for (const [a, b] of [
      [2, 3],
      [3, 2],
    ]) {
      const { history } = merge(merge(start(), [at(a)]).history, [at(b)]);
      assert.equal(history.pulls[0].time, "2026-01-02 00:00:00");
      assert.equal(history.pulls[0].latestTime, "2026-01-03 00:00:00");
      for (const day of [1, 4]) {
        const next = mergePulls(history, { uid: UID, pulls: [at(day)] });
        assert.deepEqual(next, { ok: false, reason: "conflict" });
      }
    }
  });

  it("saves only reads that still say something", () => {
    let history = merge(start(), [pull(10), pull(30)]).history;
    assert.equal(history.reads.length, 1);
    history = merge(history, [pull(30)]).history;
    assert.equal(history.reads.length, 1);
    history = merge(history, [pull(10), pull(20)]).history;
    assert.deepEqual(
      history.reads.map((read) => read.last),
      ["20"],
    );
  });

  it("keeps the list of reads short however often a player syncs", () => {
    let history = start();
    for (let id = 1; id <= 1000; id++) {
      history = merge(history, [pull(id), pull(id + 1)]).history;
      assert.ok(history.reads.length <= MAX_READS);
      assert.deepEqual(spans(history), [`301:1-${id + 1}`]);
    }
  });

  it("doubts reads that disagree until a full one settles it", () => {
    let history = merge(start(), [pull(10), pull(30)]).history;
    history = merge(history, [pull(10), pull(20), pull(40)]).history;
    assert.deepEqual(spans(history), []);
    // A pull no read vouches for stays doubted.
    history = merge(history, [pull(10), pull(20)]).history;
    assert.deepEqual(spans(history), ["301:10-20"]);
    const full = [pull(10), pull(20), pull(30), pull(40)];
    history = merge(history, full).history;
    assert.deepEqual(spans(history), ["301:10-40"]);
  });
});
