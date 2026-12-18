/**
 * The game's own picks next to ours: they add options, never problems.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  mainStatOptions,
  mainStatPicks,
  marksGamePicks,
  recommendedSets,
  recommendedSubstatsFromBuilds,
  setStandingNote,
  substatOptions,
} from "./character-builds.ts";
import { withGameBuild } from "../server/game-builds.ts";
import { mainStatSlotOk, setAxisOk } from "../roster/account-build-grade.ts";
import type { RosterBuildView } from "../roster/roster-build-card.ts";
import type { CharacterIndex } from "../types/investment.ts";
import artifactSets from "../data/artifact-sets.json" with { type: "json" };
import characterBases from "../data/character-bases.json" with { type: "json" };
import gameBuilds from "../data/game-builds.json" with { type: "json" };
import { toGoodKey, translateStatKey } from "../utils.ts";

const game_build: NonNullable<CharacterIndex["game_build"]> = {
  sets: [
    { key: "HeartOfTheFurnace", count: 4 },
    { key: "NoblesseOblige", count: 4 },
  ],
  main_stats: {
    sands: ["enerRech_", "atk_"],
    goblet: ["electro_dmg_"],
    circlet: ["atk_", "critDMG_"],
  },
  substats: ["enerRech_", "critRate_"],
};

const simmed = {
  key: "Alyosha",
  weapons: [],
  sets: [{ key: "NoblesseOblige", count: 4, teams: 1 }],
  main_stats: {
    sands: [{ key: "atk_", teams: 1 }],
    goblet: [{ key: "electro_dmg_", teams: 1 }],
    circlet: [{ key: "critRate_", teams: 1 }],
  },
  high_substat_rolls_liquid: {
    teams: 1,
    configs: 1,
    mean: {},
    ranked: [{ key: "critRate_", mean: 12 }],
  },
} as unknown as CharacterIndex;

const both: CharacterIndex = { ...simmed, game_build };

const wearing = (set: string, mains: Record<string, string>) =>
  ({
    weapon: null,
    setCounts: [{ setKey: set, count: 4 }],
    piecesBySlot: Object.fromEntries(
      Object.entries(mains).map(([slot, mainStatKey]) => [
        slot,
        { setKey: set, mainStatKey },
      ]),
    ),
  }) as unknown as RosterBuildView;

describe("the game's picks next to ours", () => {
  it("adds its sets after ours, once each, and says where they come from", () => {
    const sets = recommendedSets(both);
    assert.deepEqual(
      sets.map((set) => set.kind === "single" && set.key),
      ["NoblesseOblige", "HeartOfTheFurnace"],
    );
    assert.equal(setStandingNote(sets[0]!), null);
    assert.equal(setStandingNote(sets[1]!), "Recommended in-game");
  });

  it("marks the game's picks only where ours are next to them", () => {
    assert.equal(marksGamePicks(both), true);
    assert.equal(marksGamePicks(withGameBuild("Linnea", null)!), false);
  });

  it("keeps the element a set needs when sets were never compared", () => {
    const [set] = recommendedSets({
      sets: [
        {
          key: "DeepwoodMemories",
          count: 4,
          teams: 2,
          needs_element: "Dendro",
        },
      ],
    });
    assert.equal(set?.needsElement, "Dendro");
  });

  it("shows how far behind a set was when we simmed it and it lost", () => {
    const sets = recommendedSets({
      ...both,
      set_ranking: [
        { key: "NoblesseOblige", count: 4, pct_vs_best: [0] },
        { key: "HeartOfTheFurnace", count: 4, pct_vs_best: [-9] },
      ],
    } as CharacterIndex);
    assert.deepEqual(sets.map(setStandingNote), [
      "Best or close in 1 of 1 team",
      "Recommended in-game · -9.0% team DPS vs the best set",
    ]);
  });

  it("matches a 2pc + 2pc pair whichever way round it is", () => {
    const pair = (halves: [string[], string[]]) => ({
      sets: [],
      set_pairs: [{ sets: halves, teams: 1 }],
      game_build: {
        ...game_build,
        sets: [{ halves: [["B", "A"], ["C"]] as [string[], string[]] }],
      },
    });
    assert.equal(recommendedSets(pair([["C"], ["A", "B"]])).length, 1);
    assert.equal(recommendedSets(pair([["C"], ["A"]])).length, 2);
  });

  it("adds main stats but leaves the crit circlet to our sims", () => {
    assert.deepEqual(mainStatOptions(both, "sands"), ["atk_", "enerRech_"]);
    assert.deepEqual(mainStatPicks(both, "sands"), [
      { key: "atk_", inGame: false },
      { key: "enerRech_", inGame: true },
    ]);
    assert.deepEqual(mainStatOptions(both, "circlet", { onFavonius: true }), [
      "critRate_",
      "atk_",
    ]);
  });

  it("doesn't let a game set change which crit circlet we settled on", () => {
    const codex = {
      ...simmed,
      sets: [{ key: "ObsidianCodex", count: 4, teams: 3 }],
      main_stats: {
        ...simmed.main_stats,
        circlet: [{ key: "critDMG_", teams: 3 }],
      },
      crit_rate_circlet_pct: -8,
    };
    const circlet = (builds: CharacterIndex) =>
      mainStatOptions(builds, "circlet");
    assert.deepEqual(circlet(codex), ["critDMG_"]);
    assert.deepEqual(circlet({ ...codex, game_build }), ["critDMG_", "atk_"]);
  });

  it("adds substats to show without changing the graded ones", () => {
    assert.deepEqual(
      substatOptions(both).map((row) => [row.key, row.source]),
      [
        ["critRate_", "high"],
        ["atk_", "main"],
        ["enerRech_", "game"],
      ],
    );
    assert.deepEqual(
      recommendedSubstatsFromBuilds(both),
      recommendedSubstatsFromBuilds(simmed),
    );
  });
});

describe("Build Audit with the game's picks", () => {
  const view = wearing("HeartOfTheFurnace", { sands: "enerRech_" });

  it("accepts gear only the game recommends", () => {
    assert.equal(setAxisOk(view, simmed), false);
    assert.equal(setAxisOk(view, both), true);
    assert.equal(mainStatSlotOk(view, simmed, "sands"), false);
    assert.equal(mainStatSlotOk(view, both, "sands"), true);
  });

  it("never fails gear on the game's word alone", () => {
    const gameOnly: CharacterIndex = {
      key: "Linnea",
      weapons: [],
      sets: [],
      main_stats: { sands: [], goblet: [], circlet: [] },
      game_build,
    };
    const other = wearing("GoldenTroupe", { sands: "hp_" });
    assert.equal(setAxisOk(other, gameOnly), true);
    assert.equal(mainStatSlotOk(other, gameOnly, "sands"), true);
  });
});

describe("withGameBuild", () => {
  it("stands alone without sims, and stays null without either", () => {
    const linnea = withGameBuild("Linnea", null);
    assert.equal(linnea?.weapons.length, 0);
    assert.equal(recommendedSets(linnea!).length, 2);
    assert.equal(withGameBuild("HuTao", null), null);
    assert.equal(withGameBuild("constructor", null), null);
  });
});

describe("game-builds.json", () => {
  const setKeys = new Set(artifactSets.map((set) => toGoodKey(set.name)));

  it("only names characters, sets and stats the app knows", () => {
    for (const [key, build] of Object.entries(gameBuilds)) {
      assert.ok(key.startsWith("Traveler") || key in characterBases, key);
      for (const set of build.sets) {
        const keys = "key" in set ? [set.key!] : set.halves!.flat();
        for (const setKey of keys) assert.ok(setKeys.has(setKey), setKey);
      }
      const mains = Object.values(build.main_stats);
      for (const slot of mains) assert.ok(slot.length > 0, key);
      for (const stat of [...mains.flat(), ...build.substats]) {
        assert.notEqual(translateStatKey(stat), stat, `${key}: ${stat}`);
      }
    }
  });
});
