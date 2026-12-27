import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pullOutcome } from "./featured.ts";
import { bannerPity } from "./pity.ts";
import { emptyPullHistory, mergePulls } from "./pull-history.ts";
import type { Pull, WishBanner } from "./pull.ts";

const UID = "600000001";
const FURINA = "10000089";
const DILUC = "10000016";

/** "." is a 3-star; anything else is a 5-star with that item ID. */
function pity(banner: WishBanner, ...reads: string[][]) {
  let history = emptyPullHistory(UID);
  reads.forEach((read, r) => {
    const pulls = read.map((itemId, i): Pull => ({
      id: String((r + 1) * 1000 + i),
      banner,
      itemId: itemId === "." ? "11301" : itemId,
      rank: itemId === "." ? 3 : 5,
      time: "2026-01-02 03:04:05",
    }));
    const result = mergePulls(history, { uid: UID, pulls });
    assert.ok(result.ok);
    history = result.history;
  });
  const result = bannerPity(history, banner);
  assert.ok(result);
  return result;
}
const outcome = (banner: WishBanner, itemId: string, day: string) =>
  pullOutcome({ banner, itemId, time: `${day} 12:00:00` });

describe("bannerPity", () => {
  it("counts from the last 5-star, and marks the first one as a minimum", () => {
    const result = pity("301", [".", ".", DILUC, ".", FURINA, "."]);
    assert.deepEqual(result.since, { count: 1, exact: true });
    assert.deepEqual(
      result.fiveStars.map((f) => f.pity),
      [
        { count: 2, exact: true },
        { count: 3, exact: false },
      ],
    );
  });

  it("starts over after a hole", () => {
    const result = pity("301", [DILUC, "."], [".", "."]);
    assert.deepEqual(result.since, { count: 2, exact: false });
    assert.equal(result.guarantee, "unknown");
  });

  it("claims nothing across reads that disagree", () => {
    const at = (id: string, itemId = ""): Pull => ({
      id,
      banner: "301",
      itemId: itemId || "11301",
      rank: itemId ? 5 : 3,
      time: "2026-01-02 03:04:05",
    });
    let history = emptyPullHistory(UID);
    for (const pulls of [
      [at("10", DILUC), at("30")],
      [at("10", DILUC), at("20"), at("40")],
    ]) {
      const result = mergePulls(history, { uid: UID, pulls });
      assert.ok(result.ok);
      history = result.history;
    }
    const result = bannerPity(history, "301");
    assert.deepEqual(result?.since, { count: 1, exact: false });
    assert.equal(result?.guarantee, "unknown");
  });

  it("knows the character guarantee from the last 5-star", () => {
    assert.equal(pity("301", [FURINA, DILUC, "."]).guarantee, "guaranteed");
    assert.equal(pity("301", [DILUC, FURINA]).guarantee, "not-guaranteed");
    assert.equal(pity("301", [DILUC, ""]).guarantee, "unknown");
    assert.equal(pity("301", ["."]).guarantee, "unknown");
  });

  it("never guesses the weapon or Chronicled guarantee", () => {
    assert.equal(pity("302", ["11501"]).guarantee, "unknown");
    assert.equal(pity("302", ["11509"]).guarantee, "unknown");
    assert.equal(pity("500", [DILUC]).guarantee, "unknown");
    assert.equal(pity("200", [DILUC]).guarantee, null);
    assert.equal(pity("100", ["."]).guarantee, null);
  });

  it("has nothing to say about a banner without pulls", () => {
    assert.equal(bannerPity(emptyPullHistory(UID), "301"), null);
  });
});

describe("pullOutcome", () => {
  it("knows when a standard character was featured", () => {
    assert.equal(outcome("301", "10000042", "2021-02-24"), "featured");
    assert.equal(outcome("301", "10000042", "2021-06-01"), "off-banner");
    for (const day of ["2021-02-16", "2021-02-18", "2021-03-01", "2021-03-03"])
      assert.equal(outcome("301", "10000042", day), "unknown", day);
    assert.equal(outcome("301", "10000042", "2021-03-04"), "off-banner");
  });

  it("never flips over times a day apart, which a merge accepts", () => {
    for (const itemId of ["10000042", "10000069", "10000079", "10000109"]) {
      let previous: string | null = null;
      for (let day = 0; day < 2000; day++) {
        const ms = Date.UTC(2020, 8, 28) + day * 86_400_000;
        const date = new Date(ms).toISOString().slice(0, 10);
        const now = outcome("301", itemId, date);
        const flipped =
          previous !== now && previous !== "unknown" && now !== "unknown";
        assert.ok(!previous || !flipped, `${itemId} ${date}`);
        previous = now;
      }
    }
  });

  it("judges weapons the same way", () => {
    assert.equal(outcome("302", "11501", "2026-01-02"), "off-banner");
    assert.equal(outcome("302", "11501", "2021-05-25"), "featured");
    assert.equal(outcome("302", "11509", "2026-01-02"), "featured");
  });

  it("leaves the rest unknown or unjudged", () => {
    assert.equal(outcome("500", DILUC, "2026-01-02"), "unknown");
    assert.equal(outcome("301", "", "2026-01-02"), "unknown");
    assert.equal(outcome("301", "11501", "2026-01-02"), "unknown");
    assert.equal(outcome("200", DILUC, "2026-01-02"), null);
  });
});
