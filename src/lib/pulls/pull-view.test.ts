import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Pull } from "./pull.ts";
import { emptyPullHistory, mergePulls } from "./pull-history.ts";
import type { PullItems } from "./pull-items.ts";
import { accountOptions, pullDate, pullLanes, pullSpan } from "./pull-view.ts";

const NOW = new Date(2026, 11, 27);
const ITEMS: PullItems = new Map([
  ["10000089", { name: "Furina", rank: 5, nameId: "Furina" }],
  ["10000035", { name: "Qiqi", rank: 5, nameId: "Qiqi" }],
  ["13501", { name: "Staff of Homa", rank: 5, art: "a", icon: "b" }],
]);

/** Consecutive pulls on one banner. An item ID is a 5-star, "" a 3-star. */
function run(banner: Pull["banner"], itemIds: string[], from = 0): Pull[] {
  return itemIds.map((itemId, i) => ({
    id: String(1_767_323_000_000_000_000n + BigInt(from + i)),
    banner,
    itemId: itemId || "11301",
    rank: itemId ? 5 : 3,
    time: `2026-01-02 03:04:${String(i).padStart(2, "0")}`,
  }));
}

function lanes(pulls: Pull[]) {
  const uid = "600000001";
  const result = mergePulls(emptyPullHistory(uid), { uid, pulls });
  assert.ok(result.ok);
  return pullLanes(result.history, ITEMS, NOW);
}

describe("pullLanes", () => {
  it("shows the next 5-star and the past ones, newest first", () => {
    const pulls = run("301", ["", "10000089", "", "", "10000035", "", "", ""]);
    const [lane] = lanes(pulls);
    assert.deepEqual(lane.next, {
      count: "3",
      max: 90,
      part: 3 / 90,
      guarantee: "Guaranteed",
    });
    assert.deepEqual(
      lane.past.map((p) => [p.item?.name, p.pity, p.offBanner, p.date]),
      [
        ["Qiqi", "3", true, "Jan 2"],
        // Pulls before the first one saved are unknown.
        ["Furina", "2+", false, "Jan 2"],
      ],
    );
  });

  it("says when a guarantee can't be known", () => {
    const guarantees = lanes([
      ...run("302", ["13501", ""]),
      ...run("200", ["10000035", ""], 10),
      ...run("500", ["", ""], 20),
    ]).map(({ title, next }) => [title, next?.guarantee, next?.count]);
    assert.deepEqual(guarantees, [
      ["Weapon", "Guarantee unknown", "1"],
      ["Standard", "", "1"],
      ["Chronicled", "Guarantee unknown", "2+"],
    ]);
  });

  it("shows the beginner banner only for its 5-star", () => {
    assert.deepEqual(lanes(run("100", ["", ""])), []);
    const [lane] = lanes(run("100", ["", "10000035"]));
    assert.equal(lane.next, null);
    assert.equal(lane.past.length, 1);
  });

  it("keeps a 5-star nobody can name", () => {
    assert.equal(lanes(run("301", ["10000999"]))[0].past[0].item, null);
  });

  it("never fills past the end", () => {
    const [lane] = lanes(run("302", ["13501", ...Array(95).fill("")]));
    assert.equal(lane.next?.part, 1);
  });
});

it("dates pulls by day this year and by month before", () => {
  assert.equal(pullDate("2026-12-09 23:59:59", NOW), "Dec 9");
  assert.equal(pullDate("2025-12-09 23:59:59", NOW), "Dec 2025");
});

it("names accounts by server, with the UID only to tell two apart", () => {
  assert.deepEqual(
    accountOptions(["600000001", "800000001", "1800000001"]).map(
      (o) => o.label,
    ),
    ["America", "Asia 800000001", "Asia 1800000001"],
  );
  // Not a UID we would take now, but the database could hold it.
  assert.deepEqual(
    accountOptions(["600000001", "1000000001"]).map((o) => o.label),
    ["America", "Unknown server"],
  );
});

it("says which months a file covers", () => {
  const at = (time: string) => ({ ...run("301", [""])[0]!, time });
  const last = at("2026-12-26 21:04:11");
  assert.equal(pullSpan([last]), "Dec 2026");
  assert.equal(
    pullSpan([last, at("2025-01-03 01:02:03")]),
    "Jan 2025 – Dec 2026",
  );
});
