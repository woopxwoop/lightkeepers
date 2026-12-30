/**
 * Run: pnpm exec tsx --test src/lib/characters/invest-cards.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  crownGainLabel,
  formatGain,
  INVEST_TIER_SHORT,
  investRows,
  investTip,
  investTone,
} from "./invest-cards.ts";

describe("investRows", () => {
  it("scales bars to the card's own largest gain", () => {
    const rows = investRows([
      {
        key: "burst",
        name: "Burst",
        mean: 11.8,
        median: 10,
        priority: "solid",
      },
      {
        key: "skill",
        name: "Skill",
        mean: 5.9,
        median: 5.9,
        priority: "modest",
      },
    ]);
    assert.equal(rows[0]!.gain, 11.8);
    assert.equal(rows[0]!.bar, 100);
    assert.equal(rows[1]!.bar, 50);
  });

  it("keeps tiny gains visible as a sliver", () => {
    const rows = investRows([
      { key: "a", name: "A", mean: 10, median: 10 },
      { key: "b", name: "B", mean: 0.01, median: 0.01 },
    ]);
    assert.equal(rows[1]!.bar, 2);
  });

  it("guide rows have no gain and no bar", () => {
    const [row] = investRows([{ key: "c1", name: "C1", priority: "high" }]);
    assert.equal(row!.gain, null);
    assert.equal(row!.bar, 0);
  });
});

describe("investTip", () => {
  it("shows a single gain when the displayed ends match", () => {
    const step = "C2 → C3";
    const row = { step, gain: 8.78, min: 8.78, max: 8.78, teams: 1 };
    assert.deepEqual(investTip("constellation", row), [
      step,
      "+8.8% DPS in 1 team",
    ]);
    assert.deepEqual(
      investTip("constellation", { ...row, max: 8.81, teams: 3 }),
      [step, "+8.8% DPS across 3 teams"],
    );
  });
  const row = { gain: 11.6, min: -0.5, max: 18.94, teams: 7 };
  it("says what is measured, then the range across teams", () => {
    assert.deepEqual(investTip("talent", row), [
      "Talent level 1 → 9",
      "−0.5% to +18.9% DPS across 7 teams",
    ]);
    assert.equal(
      investTip("signature", { ...row, teams: 1 })[1],
      "−0.5% to +18.9% DPS across 1 team",
    );
    assert.equal(
      investTip("level", { ...row, teams: undefined })[1],
      "−0.5% to +18.9% DPS",
    );
  });
  it("never gives a range that wasn't simulated", () => {
    for (const missing of [
      { gain: null },
      { min: undefined },
      { max: undefined },
    ]) {
      assert.equal(
        investTip("constellation", { ...row, ...missing })[1],
        "From the build guide, not simulated.",
      );
    }
  });
});

describe("investTone", () => {
  it("only solid and above read as strong gains", () => {
    assert.equal(investTone("exceptional"), "strong");
    assert.equal(investTone("solid"), "strong");
    assert.equal(investTone("modest"), "mild");
    assert.equal(investTone("negligible"), "flat");
    assert.equal(investTone(undefined), "flat");
  });
});

describe("formatGain", () => {
  it("signs the value", () => {
    assert.equal(formatGain(11.84), "+11.8%");
    assert.equal(formatGain(-0.5), "−0.5%");
  });
});

describe("INVEST_TIER_SHORT", () => {
  it("names every tier in one word", () => {
    for (const name of Object.values(INVEST_TIER_SHORT)) {
      assert.ok(!name.includes(" "), name);
    }
  });
});

describe("crownGainLabel", () => {
  it("says what the icon and colour show", () => {
    assert.equal(
      crownGainLabel({ gain: 2.8, need: "required" }),
      "Crown, +2.8% DPS",
    );
    assert.equal(
      crownGainLabel({ gain: 1.3, need: "optional" }),
      "Optional crown, +1.3% DPS",
    );
    assert.equal(
      crownGainLabel({ gain: 0.1, need: null }),
      "Low-impact crown, +0.1% DPS",
    );
    assert.equal(
      crownGainLabel({ gain: 3.4, need: "required" }, 2),
      "2 crowns, best +3.4% DPS",
    );
  });
});
