/**
 * Run: pnpm exec tsx --test src/lib/characters/team-upgrades.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { changesByCharacter, findTeam, ladderReference, teamUpgrades } from "./team-upgrades.ts";
import type { InvestmentSim, InvestmentTeam } from "#lib/types/investment.js";

function sim(
  kind: InvestmentSim["kind"],
  cost: number,
  dps: number,
  cons: Record<string, number>,
  label = "",
): InvestmentSim {
  return {
    state_key: label || kind,
    label,
    kind,
    cost,
    dps,
    characters: Object.entries(cons).map(([key, c]) => ({
      key,
      cons: c,
      weapon: { key: key === "Mavuika" && c >= 2 ? "AThousandBlazingSuns" : "Basic", refinement: 1 },
    })),
  } as unknown as InvestmentSim;
}

const team = {
  characters: ["Bennett", "Furina", "Mavuika", "Xilonen"],
  results: [
    sim("baseline", 3, 100, { Furina: 0, Mavuika: 0 }),
    sim("vertical", 4, 112, { Furina: 1, Mavuika: 0 }, "Furina C1"),
    sim("vertical", 4, 110, { Furina: 0, Mavuika: 1 }, "Mavuika C1"),
    sim("vertical", 5, 142, { Furina: 0, Mavuika: 2 }, "Mavuika C2"),
    sim("f2p", 2, 90, { Furina: 0, Mavuika: 0 }, "free weapon"),
  ],
} as unknown as InvestmentTeam;

describe("findTeam", () => {
  it("matches members in any order", () => {
    assert.equal(findTeam([team], ["Xilonen", "Furina", "Bennett", "Mavuika"]), team);
    assert.equal(findTeam([team], ["Furina", "Bennett"]), null);
  });
});

describe("teamUpgrades", () => {
  const up = teamUpgrades(team, "Furina")!;

  it("measures vertical steps against the team's baseline, grouped by cost", () => {
    assert.equal(up.baseline.dps, 100);
    assert.deepEqual(up.tiers.map((t) => t.cost), [4]);
    assert.equal(up.tiers[0]!.rows[0]!.label, "Furina C1");
    assert.ok(Math.abs(up.tiers[0]!.rows[0]!.gain - 12) < 1e-9);
  });

  it("keeps only upgrades that involve the featured character", () => {
    assert.deepEqual(up.tiers.map((t) => t.rows.map((r) => r.label)), [["Furina C1"]]);
  });

  it("lists what changed: constellations and weapons", () => {
    assert.deepEqual(up.tiers[0]!.rows[0]!.steps, [{ kind: "cons", character: "Furina", cons: 1 }]);
    const mav = teamUpgrades(team, "Mavuika")!;
    assert.deepEqual(mav.tiers.find((t) => t.cost === 5)!.rows[0]!.steps, [
      { kind: "cons", character: "Mavuika", cons: 2 },
      { kind: "weapon", character: "Mavuika", weapon: "AThousandBlazingSuns", refinement: 1 },
    ]);
  });

  it("ignores non-pull sims", () => {
    assert.ok(up.tiers.every((t) => t.rows.every((r) => r.label !== "free weapon")));
  });
});

describe("changesByCharacter", () => {
  it("merges a character's constellation and weapon into one change", () => {
    assert.deepEqual(
      changesByCharacter([
        { kind: "cons", character: "Mavuika", cons: 2 },
        { kind: "cons", character: "Furina", cons: 1 },
        { kind: "weapon", character: "Mavuika", weapon: "Suns", refinement: 1 },
      ]),
      [
        { character: "Mavuika", cons: 2, weapon: { key: "Suns", refinement: 1 } },
        { character: "Furina", cons: 1, weapon: null },
      ],
    );
  });
});

describe("teamUpgrades exclusivity", () => {
  it("drops upgrades that also change a teammate", () => {
    const w = (key: string, cons: number) => ({ key, cons, weapon: { key: "x", refinement: 1 } });
    const t = {
      characters: ["A", "B"],
      results: [
        { kind: "baseline", cost: 1, dps: 100, label: "", state_key: "b", characters: [w("A", 0), w("B", 0)] },
        { kind: "vertical", cost: 2, dps: 110, label: "A C1", state_key: "1", characters: [w("A", 1), w("B", 0)] },
        { kind: "vertical", cost: 3, dps: 140, label: "A C1 + B C1", state_key: "2", characters: [w("A", 1), w("B", 1)] },
        { kind: "vertical", cost: 3, dps: 120, label: "A C2", state_key: "3", characters: [w("A", 2), w("B", 0)] },
      ],
    } as unknown as InvestmentTeam;
    const up = teamUpgrades(t, "A")!;
    assert.deepEqual(up.tiers.map((x) => x.rows.map((r) => r.label)), [["A C1"], ["A C2"]]);
  });
});

describe("teamUpgrades teammate weapons", () => {
  it("drops an upgrade that also swaps a teammate's weapon, even a free one", () => {
    const w = (key: string, cons: number, weapon: string) => ({ key, cons, weapon: { key: weapon, refinement: 1 } });
    const t = {
      characters: ["A", "B"],
      results: [
        { kind: "baseline", cost: 1, dps: 100, label: "", state_key: "b", characters: [w("A", 0, "x"), w("B", 0, "four1")] },
        { kind: "vertical", cost: 2, dps: 110, label: "A C1 + B four2", state_key: "1", characters: [w("A", 1, "x"), w("B", 0, "four2")] },
        { kind: "vertical", cost: 3, dps: 120, label: "A C2", state_key: "2", characters: [w("A", 2, "x"), w("B", 0, "four1")] },
      ],
    } as unknown as InvestmentTeam;
    const up = teamUpgrades(t, "A")!;
    assert.deepEqual(up.tiers.map((x) => x.rows.map((r) => r.label)), [["A C2"]]);
  });
});

describe("ladderReference", () => {
  const c = (key: string, cons: number, weapon: string) => ({
    key, cons, level: 90, talents: { auto: 9, skill: 9, burst: 9 }, weapon: { key: weapon, refinement: 1 },
  });
  const t = {
    characters: ["A", "B"],
    results: [
      { kind: "baseline", cost: 3, dps: 103, label: "", state_key: "b", characters: [c("A", 0, "f2p"), c("B", 6, "f2p")] },
      { kind: "f2p", cost: 3, dps: 106, label: "B bp", state_key: "f", characters: [c("A", 0, "f2p"), c("B", 6, "bp")] },
      { kind: "vertical", cost: 3, dps: 109, label: "B bp + A bp", state_key: "floor", characters: [c("A", 0, "bp"), c("B", 6, "bp")] },
      { kind: "vertical", cost: 4, dps: 121, label: "A C1", state_key: "1", characters: [c("A", 1, "bp"), c("B", 6, "bp")] },
    ],
  } as unknown as InvestmentTeam;

  it("uses the team's ladder floor when it has one", () => {
    assert.equal(ladderReference(t.results)!.state_key, "floor");
  });

  it("measures her upgrade cleanly against the floor", () => {
    const up = teamUpgrades(t, "A")!;
    assert.equal(up.baseline.dps, 109);
    assert.deepEqual(up.tiers[0]!.rows[0]!.steps, [{ kind: "cons", character: "A", cons: 1 }]);
  });

  it("falls back to the baseline without a floor row", () => {
    const plain = t.results.filter((r) => r.state_key !== "floor");
    assert.equal(ladderReference(plain)!.state_key, "b");
  });
});

describe("teamUpgrades teammate downgrades", () => {
  it("drops a row where a teammate is below the starting constellation", () => {
    const w = (key: string, cons: number) => ({ key, cons, weapon: { key: "x", refinement: 1 } });
    const t = {
      characters: ["A", "B"],
      results: [
        { kind: "baseline", cost: 2, dps: 100, label: "", state_key: "b", characters: [w("A", 0), w("B", 1)] },
        { kind: "vertical", cost: 3, dps: 110, label: "A C1", state_key: "1", characters: [w("A", 1), w("B", 1)] },
        { kind: "vertical", cost: 3, dps: 103, label: "A C1", state_key: "2", characters: [w("A", 1), w("B", 0)] },
      ],
    } as unknown as InvestmentTeam;
    const up = teamUpgrades(t, "A")!;
    assert.deepEqual(up.tiers[0]!.rows.map((r) => r.id), ["1"]);
  });
});

describe("teamUpgrades own downgrades", () => {
  it("drops a row where her own constellation drops for a weapon", () => {
    const w = (key: string, cons: number, weapon: string) => ({ key, cons, weapon: { key: weapon, refinement: 1 } });
    const t = {
      characters: ["A", "B"],
      results: [
        { kind: "baseline", cost: 2, dps: 100, label: "", state_key: "b", characters: [w("A", 1, "x"), w("B", 0, "y")] },
        { kind: "vertical", cost: 3, dps: 112, label: "A sig", state_key: "1", characters: [w("A", 1, "sig"), w("B", 0, "y")] },
        { kind: "vertical", cost: 3, dps: 104, label: "A C0+sig", state_key: "2", characters: [w("A", 0, "sig"), w("B", 0, "y")] },
      ],
    } as unknown as InvestmentTeam;
    assert.deepEqual(teamUpgrades(t, "A")!.tiers[0]!.rows.map((r) => r.id), ["1"]);
  });
});
