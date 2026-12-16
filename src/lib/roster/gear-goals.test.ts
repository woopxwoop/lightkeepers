/**
 * Unit tests for the Build Audit gear tiles.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ArtifactAudit } from "./artifact-audit.ts";
import { gearGoals, shortStatName, type GearGoal } from "./gear-goals.ts";
import type { CharacterIndex } from "../types/investment.ts";

const builds = {
  sets: [
    { key: "ObsidianCodex", count: 4, teams: 10 },
    { key: "Scroll", count: 2, teams: 3 },
  ],
  main_stats: {
    sands: [{ key: "atk_" }, { key: "eleMas" }, { key: "hp_" }],
    goblet: [{ key: "pyro_dmg_" }],
    circlet: [],
  },
} as unknown as CharacterIndex;

const SLOTS = ["flower", "plume", "sands", "goblet", "circlet"] as const;

/** `sets[i]` and `mains[i]` per slot; null leaves the slot empty. */
function audit(
  sets: (string | null)[],
  rest: Partial<ArtifactAudit> = {},
): ArtifactAudit {
  const mains = ["hp", "atk", "hp_", "pyro_dmg_", "critRate_"];
  return {
    set: { ok: false, detail: "" },
    mains: [],
    er: null,
    crit: null,
    pieces: SLOTS.map((slot, i) => ({
      slot,
      piece: sets[i] ? { setKey: sets[i], mainStatKey: mains[i] } : null,
    })),
    ...rest,
  } as unknown as ArtifactAudit;
}

const find = (goals: GearGoal[], label: string) =>
  goals.find((goal) => goal.label === label);

describe("gearGoals", () => {
  it("lists what passes and takes the audit's verdicts", () => {
    const goals = gearGoals(
      builds,
      audit(["ObsidianCodex", "ObsidianCodex", "Other", null, "Other"], {
        mains: [
          { slot: "sands", detail: "" },
          { slot: "goblet", detail: "" },
        ],
      }),
    );
    assert.deepEqual(goals, [
      {
        kind: "set",
        label: "Set",
        equipped: [],
        approved: {
          single: [
            { key: "ObsidianCodex", count: 4 },
            { key: "Scroll", count: 2 },
          ],
          pair: [],
        },
        reached: false,
      },
      {
        kind: "main",
        label: "Sands",
        slot: "sands",
        current: "hp_",
        wanted: ["atk_", "eleMas"],
        reached: false,
      },
      {
        kind: "main",
        label: "Goblet",
        slot: "goblet",
        current: null,
        wanted: ["pyro_dmg_"],
        reached: false,
      },
    ]);
  });

  it("names the approved set that is equipped", () => {
    const set = find(
      gearGoals(
        builds,
        audit(["Scroll", "Scroll", "ObsidianCodex", null, null], {
          set: { ok: true, detail: "" },
        }),
      ),
      "Set",
    );
    assert.ok(set?.kind === "set");
    assert.deepEqual(set.equipped, ["Scroll"]);
    assert.equal(set.reached, true);
  });

  it("splits 2pc + 2pc halves from full sets", () => {
    const paired = {
      sets: [
        { key: "Gilded", count: 2 },
        { key: "Deepwood", count: 4 },
        { key: "Flower", count: 2 },
      ],
    } as unknown as CharacterIndex;
    const set = find(gearGoals(paired, null), "Set");
    assert.ok(set?.kind === "set");
    assert.deepEqual(set.approved, {
      single: [{ key: "Deepwood", count: 4 }],
      pair: [
        { key: "Gilded", count: 2 },
        { key: "Flower", count: 2 },
      ],
    });
  });

  it("adds ER and CRIT only when the audit checks them", () => {
    const goals = gearGoals(
      builds,
      audit([], { er: { ok: false, detail: "", have: 11.2, target: 51.8 } }),
    );
    assert.deepEqual(find(goals, "ER"), {
      kind: "stat",
      label: "ER",
      statKey: "enerRech_",
      current: 11,
      target: 52,
      reached: false,
    });
    assert.equal(find(goals, "CRIT"), undefined);
  });

  it("is a recommendation, not a failure, without artifacts", () => {
    const goals = gearGoals(builds, null);
    assert.deepEqual(
      goals.map((goal) => [goal.label, goal.reached]),
      [
        ["Set", null],
        ["Sands", null],
        ["Goblet", null],
      ],
    );
  });

  it("leaves main stats out when artifacts barely matter", () => {
    const checklist = {
      ...builds,
      stat_recommendations: { mode: "checklist", teams: 4 },
    } as CharacterIndex;
    assert.deepEqual(
      gearGoals(checklist, null).map((goal) => goal.label),
      ["Set"],
    );
    const unmeasured = {
      ...builds,
      stat_recommendations: { mode: "checklist", teams: 0 },
    } as CharacterIndex;
    assert.deepEqual(
      gearGoals(unmeasured, null).map((goal) => goal.label),
      ["Set", "Sands", "Goblet"],
    );
  });
});

describe("shortStatName", () => {
  it("abbreviates long stats and leaves short ones", () => {
    assert.equal(shortStatName("eleMas"), "EM");
    assert.equal(shortStatName("pyro_dmg_"), "Pyro DMG");
    assert.equal(shortStatName("critRate_"), "CRIT Rate");
  });
});
