import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Pull } from "./pull.ts";
import {
  emptyPullHistory,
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
  history.ranges.map((r) => `${r.banner}:${r.first}-${r.last}`);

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
    ]);
    assert.deepEqual(spans(history), ["301:1-3", "302:2-2"]);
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
    ] as Partial<Pull>[]) {
      const pulls = [pull(2), pull(1, over)];
      assert.deepEqual(mergePulls(history, { uid: UID, pulls }), {
        ok: false,
        reason: "conflict",
      });
    }
  });

  it("counts pulls only one side has", () => {
    const { history } = merge(start(), [pull(1), pull(4), pull(6)]);
    assert.equal(merge(history, [pull(4), pull(6), pull(8)]).unmatched, 0);
    // The read has 5 where the history has nothing, and lacks 4.
    assert.equal(merge(history, [pull(1), pull(5), pull(6)]).unmatched, 2);
  });
});
