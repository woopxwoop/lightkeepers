/**
 * Unit tests for the Analytics tab's data shaping.
 *
 * Run: pnpm test:unit
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bossClearsView,
  lineUpTeammates,
  teamHistory,
  usageHeadline,
  versionLabel,
} from "./character-analytics-view.ts";

describe("versionLabel", () => {
  it("shortens Abyss phases and falls back to the number", () => {
    assert.equal(versionLabel({ version_name: "v6.6(Phase II)", version_number: 62 }), "v6.6 II");
    assert.equal(versionLabel({ version_name: "v7.2", version_number: 11 }), "v7.2");
    assert.equal(versionLabel({ version_name: null, version_number: 9 }), "v9");
  });
});

const point = (n: number, usage: number, own = 90) => ({
  version_number: n,
  version_name: `v${n}`,
  usage_rate: usage,
  ownership_rate: own,
});

describe("usageHeadline", () => {
  it("reports now, change, ownership, peak and low", () => {
    const h = usageHeadline([point(1, 60), point(2, 99), point(3, 41.7), point(4, 91.1, 94.4)])!;
    assert.equal(h.now, 91.1);
    assert.ok(Math.abs(h.delta! - 49.4) < 1e-9);
    assert.equal(h.ownership, 94.4);
    assert.deepEqual(h.peak, { index: 1, rate: 99, label: "v2" });
    assert.deepEqual(h.low, { index: 2, rate: 41.7, label: "v3" });
  });

  it("has no change with one version, and nothing with none", () => {
    assert.equal(usageHeadline([point(1, 10)])!.delta, null);
    assert.equal(usageHeadline([]), null);
  });

  it("gives ties to the latest version", () => {
    const h = usageHeadline([point(1, 50), point(2, 50)])!;
    assert.equal(h.peak.index, 1);
    assert.equal(h.low.index, 1);
  });
});

describe("lineUpTeammates", () => {
  it("keeps each teammate in one column on every row", () => {
    const rows = [
      ["Escoffier", "Skirk", "Vodyanitsa"],
      ["Kazuha", "Neuvillette", "Xilonen"],
      ["Neuvillette", "Escoffier", "Vodyanitsa"],
      ["Citlali", "Escoffier", "Neuvillette"],
      ["Escoffier", "Skirk", "Mona"],
    ];
    const lined = lineUpTeammates(rows, 3);
    const columnOf = new Map<string, Set<number>>();
    lined.forEach((row) =>
      row.forEach((k, col) => {
        if (k) columnOf.set(k, (columnOf.get(k) ?? new Set()).add(col));
      }),
    );
    for (const [k, cols] of columnOf) assert.equal(cols.size, 1, k);
    lined.forEach((row, i) =>
      assert.deepEqual([...row].sort(), [...rows[i]!].sort()),
    );
  });

  it("moves a clashing teammate to a free slot rather than dropping them", () => {
    // A and B share column wishes in a row where both appear.
    const lined = lineUpTeammates([["A", "C"], ["B", "D"], ["A", "B"]], 2);
    assert.deepEqual([...lined[2]!].sort(), ["A", "B"]);
  });
});

describe("teamHistory", () => {
  const usage = [1, 2, 3, 4, 5, 6, 7].map((n) => point(n, 50));
  const team = (v: number, members: string[], usage_rate: number) => ({
    version_number: v,
    team_key: members.join("-"),
    members,
    usage_rate,
  });

  it("uses the last versions as columns and merges a team across versions", () => {
    const h = teamHistory(
      [
        team(1, ["Furina", "A", "B", "C"], 99), // outside the window
        team(6, ["Furina", "A", "B", "C"], 10),
        team(7, ["C", "B", "Furina", "A"], 20), // same members, other order
      ],
      usage,
      "Furina",
    );
    assert.deepEqual(h.versions.map((v) => v.label), ["v2", "v3", "v4", "v5", "v6", "v7"]);
    assert.equal(h.rows.length, 1);
    assert.deepEqual(h.rows[0]!.cells, [null, null, null, null, 10, 20]);
    assert.ok(!h.rows[0]!.teammates.includes("Furina"));
  });

  it("ranks by total usage in the window, ties to the newer team", () => {
    const h = teamHistory(
      [
        team(7, ["Furina", "A", "B", "C"], 5),
        team(7, ["Furina", "D", "E", "F"], 30),
        team(5, ["Furina", "G", "H", "I"], 20),
        team(6, ["Furina", "G", "H", "I"], 20), // 40 in total, gone in v7
        team(6, ["Furina", "J", "K", "L"], 5), // ties A-B-C, older
      ],
      usage,
      "Furina",
    );
    assert.deepEqual(
      h.rows.map((r) => r.teammates.join("")),
      ["GHI", "DEF", "ABC", "JKL"],
    );
  });
});

describe("bossClearsView", () => {
  const row = (v: number, slot: number, id: number, clears: number) => ({
    version_number: v,
    version_name: `v${v}`,
    slot_index: slot,
    enemy_id: id,
    enemy_name: `Boss ${id}`,
    asset: null,
    clears,
  });

  it("splits her clears across bosses, latest version and all versions", () => {
    const view = bossClearsView([
      row(1, 0, 10, 300),
      row(1, 1, 11, 100),
      row(2, 0, 11, 30),
      row(2, 1, 12, 70),
      row(2, 2, 13, 0), // never used there: dropped
    ]);
    assert.equal(view.latestLabel, "v2");
    assert.deepEqual(
      view.latest.map((b) => [b.enemyId, b.clears, Math.round(b.share)]),
      [
        [12, 70, 70],
        [11, 30, 30],
      ],
    );
    assert.deepEqual(
      view.allTime.map((b) => [b.enemyId, b.clears, b.versions, Math.round(b.share)]),
      [
        [10, 300, 1, 60],
        [11, 130, 2, 26],
        [12, 70, 1, 14],
      ],
    );
  });

  it("is empty without rows", () => {
    assert.deepEqual(bossClearsView([]), { latestLabel: null, latest: [], allTime: [] });
  });
});
