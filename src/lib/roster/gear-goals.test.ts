/**
 * Unit tests for the Build Audit gear tiles.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ArtifactAudit } from "./artifact-audit.ts";
import { gearGoals, shortStatName, type GearGoal } from "./gear-goals.ts";
import {
  mainStatOptions,
  recommendedSets,
  setStandingNote,
} from "#lib/characters/character-builds.js";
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
  it("offers both crit circlets unless CRIT Rate is for Favonius", () => {
    const withWeapon = (weapon: string) =>
      ({
        ...builds,
        main_stats: {
          ...builds.main_stats,
          circlet: [{ key: "critRate_" }, { key: "eleMas" }],
        },
        build_examples: [
          { weapon: { key: weapon }, main_stats: { circlet: "critRate_" } },
        ],
      }) as unknown as CharacterIndex;
    const wanted = (b: CharacterIndex, a: ArtifactAudit | null = null) => {
      const goal = find(gearGoals(b, a), "Circlet");
      return goal?.kind === "main" ? goal.wanted : null;
    };
    const both = ["critRate_", "critDMG_", "eleMas"];
    const rateOnly = ["critRate_", "eleMas"];
    assert.deepEqual(wanted(withWeapon("Deathmatch")), both);
    assert.deepEqual(wanted(withWeapon("FavoniusLance")), rateOnly);
    // The player's own weapon decides when we know it.
    const none = [null, null, null, null, null];
    assert.deepEqual(
      wanted(
        withWeapon("FavoniusLance"),
        audit(none, {
          critGear: { onFavonius: false, onCritRateSet: false },
        }),
      ),
      both,
    );
    assert.deepEqual(
      wanted(
        withWeapon("Deathmatch"),
        audit(none, {
          critGear: { onFavonius: true, onCritRateSet: false },
        }),
      ),
      rateOnly,
    );
  });

  it("keeps CRIT DMG alone only on a set that grants CRIT Rate", () => {
    const critDmg = (set: string, extra: Partial<CharacterIndex> = {}) =>
      ({
        ...builds,
        sets: [{ key: set, count: 4, teams: 3 }],
        set_pairs: [],
        main_stats: { ...builds.main_stats, circlet: [{ key: "critDMG_" }] },
        ...extra,
      }) as unknown as CharacterIndex;
    const both = ["critDMG_", "critRate_"];
    const wanted = (
      b: CharacterIndex,
      worn?: { onFavonius: boolean; onCritRateSet: boolean },
    ) => mainStatOptions(b, "circlet", worn);
    const worn = (onCritRateSet: boolean) => ({
      onFavonius: false,
      onCritRateSet,
    });

    assert.deepEqual(wanted(critDmg("MarechausseeHunter")), ["critDMG_"]);
    assert.deepEqual(wanted(critDmg("GoldenTroupe")), both);

    // The set worn decides, not the character.
    const columbina = critDmg("NightOfTheSkysUnveiling");
    assert.deepEqual(wanted(columbina, worn(true)), ["critDMG_"]);
    assert.deepEqual(wanted(columbina, worn(false)), both);
    // A recommended support set, even behind another, allows either.
    const row = (key: string, pct: number) => ({
      key,
      count: 4,
      teams: 1,
      pct_vs_best: [pct],
    });
    assert.deepEqual(
      wanted(
        critDmg("NightOfTheSkysUnveiling", {
          set_ranking: [
            row("NightOfTheSkysUnveiling", 0),
            row("SilkenMoonsSerenade", -2),
          ],
        } as unknown as Partial<CharacterIndex>),
      ),
      both,
    );

    // A narrow loss comes down to substats, so both are fine.
    const gap = (pct: number, circlet = ["critDMG_"]) =>
      critDmg("MarechausseeHunter", {
        crit_rate_circlet_pct: pct,
        main_stats: {
          ...builds.main_stats,
          circlet: circlet.map((key) => ({ key, teams: 1 })),
        },
      });
    assert.deepEqual(wanted(gap(-1.9)), both);
    assert.deepEqual(wanted(gap(-4.8)), ["critDMG_"]);
    // Teams on other sets listing CRIT Rate don't make it right for this one.
    assert.deepEqual(wanted(gap(-4.8, both), worn(true)), ["critDMG_"]);
    assert.deepEqual(wanted(gap(-4.8, both), worn(false)), both);
    // The character page has nothing worn; every set we recommend decides.
    assert.deepEqual(wanted(gap(-4.8, both)), ["critDMG_"]);
    // Unless a build of ours wears CRIT Rate for a Favonius weapon.
    assert.deepEqual(
      wanted({
        ...gap(-4.8, both),
        build_examples: [
          {
            main_stats: { circlet: "critRate_" },
            weapon: { key: "FavoniusWarbow" },
          },
        ],
      } as unknown as CharacterIndex),
      both,
    );
    // When our sims pick CRIT Rate for a CRIT Rate set, both are fine.
    assert.deepEqual(wanted(gap(0.8, ["critRate_"])), [
      "critRate_",
      "critDMG_",
    ]);
  });

  it("orders sets by how often they are on top and says so", () => {
    const row = (
      key: string,
      pct_vs_best: number[],
      needs_element?: string,
    ) => ({
      key,
      count: 4,
      teams: pct_vs_best.length,
      pct_vs_best,
      ...(needs_element ? { needs_element } : {}),
    });
    const sets = recommendedSets({
      sets: [],
      set_ranking: [
        row("Never", [-4, -4.4]),
        row("Silken", [0, 0, -3.9]),
        row("Deepwood", [0], "Dendro"),
      ],
    });
    assert.deepEqual(
      sets.map((set) => [
        set.kind === "single" && set.key,
        set.needsElement,
        setStandingNote(set),
      ]),
      [
        ["Silken", undefined, "Best or close in 2 of 3 teams"],
        ["Deepwood", "Dendro", "Best or close in 1 of 1 team"],
        ["Never", undefined, "-4.2% team DPS vs the best set"],
      ],
    );
  });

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
        approved: [
          { kind: "single", key: "ObsidianCodex", count: 4 },
          { kind: "single", key: "Scroll", count: 2 },
        ],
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
        { key: "Gilded", count: 2, teams: 2 },
        { key: "Deepwood", count: 4, teams: 1 },
        { key: "Flower", count: 2, teams: 1 },
      ],
    } as unknown as CharacterIndex;
    const set = find(gearGoals(paired, null), "Set");
    assert.ok(set?.kind === "set");
    const any = ["Gilded", "Flower"];
    assert.deepEqual(set.approved, [
      { kind: "pair", halves: [any, any] },
      { kind: "single", key: "Deepwood", count: 4 },
    ]);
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
      mild: true,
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
