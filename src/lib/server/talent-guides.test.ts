/**
 * Talent guides (ADR-0048).
 *
 * The rule, for random sims and every guide: a guide only ever raises a
 * target, each talent ends at the higher of the two, and goals a player
 * already has are left exactly as they are.
 *
 * Run: pnpm exec tsx --test src/lib/server/talent-guides.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { talentOrder } from "../characters/character-builds.ts";
import {
  lowPriorityTalents,
  talentTargets,
} from "../characters/invest-sections.ts";
import type { CharacterOwned } from "../definitions.ts";
import { gradeOwnedBuild } from "../roster/account-build-grade.ts";
import { auditStepOrder, isTalentStep } from "../roster/audit-view.ts";
import { rosterBuildViewFromOwned } from "../roster/roster-build-card.ts";
import { TRAVELER_GUIDE_ELEMENTS } from "../utils.ts";
import characterBases from "../data/character-bases.json" with { type: "json" };
import {
  appendAuditSuggestions,
  type AuditSuggestionRow,
} from "../planner/audit-planner-goals.ts";
import {
  createCharacterGoal,
  createWeaponGoal,
  emptyGoalsState,
} from "../planner/calculator-goals.ts";
import { applyGoalEdit } from "../planner/goal-edit.ts";
import { plannerTargetFromBuilds } from "../planner/planner-targets.ts";
import { prng } from "../testing/prng.ts";
import type {
  CharacterIndex,
  ImportanceImpactTier,
  TalentSlot,
} from "../types/investment.ts";
import type { UpgradeCostsCatalog } from "../types/upgrade-costs.ts";
import {
  MAIN_TALENT_MIN,
  TALENT_GUIDES,
  USEFUL_TALENT_MIN,
  withTalentGuide,
} from "./talent-guides.ts";

const SLOTS: TalentSlot[] = ["auto", "skill", "burst"];
const CONFIG_KEY = { auto: "normal", skill: "skill", burst: "burst" } as const;
const TIERS: ImportanceImpactTier[] = [
  "exceptional",
  "high",
  "solid",
  "modest",
  "negligible",
];
const KEYS = [...TALENT_GUIDES.keys()];

const promotes = [20, 40, 50, 60, 70, 80, 90].map(
  (unlockMaxLevel, promoteLevel) => ({
    promoteLevel,
    unlockMaxLevel,
    mora: 0,
    items: [],
  }),
);

type Random = ReturnType<typeof prng>;

const pick = <T>(random: Random, from: readonly T[]) =>
  from[random.int(from.length)]!;

function drop(pct: number, tier: ImportanceImpactTier) {
  return {
    mean_pct_drop: pct,
    median_pct_drop: pct,
    min_pct_drop: pct,
    max_pct_drop: pct,
    tier,
  };
}

function gain(pct: number) {
  return {
    teams: 3,
    mean_pct_gain: pct,
    median_pct_gain: pct,
    min_pct_gain: pct,
    max_pct_gain: pct,
  };
}

/** A summary whose talents, level, ascension and crowns may each be missing. */
function sims(
  random: Random,
  key: string,
  tiers?: Record<TalentSlot, ImportanceImpactTier>,
): CharacterIndex {
  const row = () => drop(random.int(30), pick(random, TIERS));
  const some = () => random.int(4) > 0;
  const talent = (slot: TalentSlot) => (tiers ? drop(1, tiers[slot]) : row());
  return {
    key,
    weapons: [],
    sets: [],
    main_stats: { sands: [], goblet: [], circlet: [] },
    substat_rolls_liquid: { teams: 0, configs: 0, mean: {}, ranked: [] },
    talent_importance:
      tiers || some()
        ? {
            teams: 3,
            auto: talent("auto"),
            skill: talent("skill"),
            burst: talent("burst"),
            priority: SLOTS,
          }
        : undefined,
    talent_crown_importance: some()
      ? {
          teams: 3,
          auto: gain(random.int(12)),
          skill: gain(random.int(12)),
          burst: gain(random.int(12)),
          priority: SLOTS,
        }
      : undefined,
    level_importance: some() ? { teams: 3, ...row() } : undefined,
    ascension_importance: some() ? { teams: 3, ...row() } : undefined,
  };
}

const target = (summary: CharacterIndex) =>
  plannerTargetFromBuilds(summary, promotes);

function catalogOf(keys: readonly string[]): UpgradeCostsCatalog {
  const track = { proudSkillGroupId: 0, levels: [] };
  return {
    characters: keys.map((name_id) => ({
      name_id,
      game_id: 1,
      name: name_id,
      element: "Pyro",
      avatarPromoteId: 1,
      promotes,
      talents: { normal: track, skill: track, burst: track },
    })),
    weapons: [],
    materials: {},
    curves: {
      avatarLevelExp: [],
      weaponLevelExpByRarity: {},
      avatarExpItems: [],
      weaponExpItems: [],
    },
  };
}

describe("talent guides", () => {
  it("show low priority only for measured 1/1/1 targets after minimums", () => {
    const random = prng(233);
    const kit = { skills: [], constellations: [] };
    for (let run = 0; run < 1000; run++) {
      const key = pick(random, ["Candace", "Nobody", "Diona", "Nilou"]);
      const summary = sims(random, key);
      if (run % 2 === 0) {
        summary.talent_crown_importance = undefined;
        if (summary.talent_importance)
          for (const slot of SLOTS)
            summary.talent_importance[slot] = drop(random.int(2), "negligible");
      }
      if (run % 5 === 0 && summary.talent_importance)
        summary.talent_importance.teams = 0;
      if (run % 3 === 0)
        summary.guide_priority = {
          override: false,
          talent_priority: ["burst"],
        };
      const builds = withTalentGuide(key, summary);
      const expected =
        (summary.talent_importance?.teams ?? 0) > 0 &&
        Object.values(target(builds).talents).every((level) => level === 1);
      const low = lowPriorityTalents(talentTargets(kit, builds), builds);
      assert.equal(!!low, expected, key + " " + run);
      if (low && key === "Nobody")
        assert.deepEqual(
          low.rows.map((r) => r.key),
          SLOTS,
        );
    }
  });

  it("keep damage orders out of audit advice and never use sim ranks", () => {
    const random = prng(234);
    const kit = { skills: [], constellations: [] };
    const pairs = [
      "Rosaria",
      "Chongyun",
      "Aloy",
      "Lynette",
      "Ororon",
      "Collei",
      "Candace",
    ];
    const unranked = ["TravelerPyro", "Nilou", "Sucrose", "Aino", "Prune"];
    for (const key of [...pairs, ...unranked, "KaedeharaKazuha"]) {
      const plain = sims(random, key, {
        auto: "negligible",
        skill: "negligible",
        burst: "negligible",
      });
      plain.talent_crown_importance = undefined;
      plain.talent_importance!.auto = drop(2, "negligible");
      const builds = withTalentGuide(key, plain);
      assert.deepEqual(target(builds), target(plain), key);
      const view = rosterBuildViewFromOwned({
        name_id: key,
        name: key,
        isOwned: true,
      } as CharacterOwned);
      view.progress.talents = { normal: 1, skill: 1, burst: 1 };
      assert.deepEqual(
        gradeOwnedBuild({ view, builds }).adviceSteps.filter(isTalentStep),
        [],
        key,
      );
      const low = lowPriorityTalents(talentTargets(kit, builds), builds);
      assert.ok(low, key);
      assert.equal(low.ranked, !unranked.includes(key), key);
      assert.deepEqual(
        low.rows.map((row) => row.key),
        unranked.includes(key)
          ? SLOTS
          : pairs.includes(key)
            ? ["burst", "skill"]
            : ["burst", "auto", "skill"],
        key,
      );
      if (key === "KaedeharaKazuha") {
        assert.deepEqual(
          low.rows.map((row) => [row.rank, row.tied, !!row.conditional]),
          [
            [1, false, true],
            [2, true, false],
            [2, true, false],
          ],
        );
      }
      const missing = { ...plain, talent_importance: undefined };
      assert.deepEqual(withTalentGuide(key, missing), missing, key);
      assert.deepEqual(
        talentTargets(kit, withTalentGuide(key, missing)),
        [],
        key,
      );
    }
  });

  it("match the audit's ordered base targets on Builds for every character", () => {
    const random = prng(481);
    const kit = { skills: [], constellations: [] };
    const keys = [
      ...Object.keys(characterBases),
      ...TRAVELER_GUIDE_ELEMENTS.map((element) => "Traveler" + element),
    ];
    for (const key of keys) {
      for (let run = 0; run < 12; run++) {
        const summary = sims(random, key);
        if (run === 0) summary.talent_importance = undefined;
        const builds = withTalentGuide(key, summary);
        const rows = talentTargets(kit, builds);
        const at = key + " run " + run;
        if (!builds.talent_importance && !TALENT_GUIDES.has(key)) {
          assert.deepEqual(rows, [], at);
          continue;
        }
        const view = rosterBuildViewFromOwned({
          name_id: key,
          name: key,
          isOwned: true,
        } as CharacterOwned);
        view.progress.constellation = random.int(7);
        const grade = gradeOwnedBuild({ view, builds });
        const goals = auditStepOrder(grade.goals.filter(isTalentStep), builds);
        assert.equal(rows.length, 3, at);
        assert.deepEqual(
          rows.map((row) => [CONFIG_KEY[row.key], row.level]),
          goals.map((goal) => [goal.kind, goal.target]),
          at,
        );
        if (!builds.talent_importance)
          assert.ok(
            rows.every((row) => row.gain === null),
            at,
          );
      }
    }
  });

  it("use real character keys", () => {
    for (const key of KEYS) assert.ok(Object.hasOwn(characterBases, key), key);
  });

  it("keep the approved support priorities and minimums without sim gains", () => {
    const random = prng(15);
    const cases: [string, TalentSlot[], number[]][] = [
      ["Barbara", ["skill", "burst"], [1, 8, 6]],
      ["Dahlia", ["burst"], [1, 1, 8]],
      ["Dehya", ["skill", "burst"], [1, 6, 1]],
      ["Dori", ["burst", "skill"], [1, 1, 8]],
      ["Ineffa", ["skill", "burst"], [1, 8, 1]],
      ["Jahoda", ["burst", "skill"], [1, 1, 8]],
      ["Jean", ["burst", "skill"], [1, 1, 8]],
      ["Kirara", ["skill", "burst"], [1, 8, 1]],
      ["LanYan", ["skill", "burst"], [1, 8, 1]],
      ["Mika", ["burst", "skill"], [1, 6, 8]],
      ["Sayu", ["burst", "skill"], [1, 1, 8]],
      ["Sigewinne", ["skill", "burst"], [1, 8, 1]],
      ["Xianyun", ["burst", "skill"], [1, 1, 8]],
      ["Yaoyao", ["skill", "burst"], [1, 8, 8]],
      ["Qiqi", ["skill", "burst"], [1, 8, 6]],
      ["Anastasya", ["skill", "burst"], [1, 8, 8]],
      ["Danica", ["burst", "skill"], [1, 6, 8]],
      ["Vesna", ["skill", "burst"], [1, 8, 6]],
      ["Lohen", ["skill", "burst"], [1, 8, 6]],
      ["Nefer", ["skill", "burst"], [1, 8, 1]],
      ["Venti", ["burst", "skill"], [1, 6, 8]],
      ["Iansan", ["burst"], [1, 1, 8]],
      ["Cyno", ["burst", "skill"], [1, 6, 8]],
      ["Klee", ["auto", "burst", "skill"], [8, 6, 8]],
      ["YumemizukiMizuki", ["skill", "burst"], [1, 8, 6]],
    ];
    for (const [key, order, levels] of cases) {
      const summary = sims(random, key, {
        auto: "negligible",
        skill: "negligible",
        burst: "negligible",
      });
      summary.talent_crown_importance = undefined;
      const guided = withTalentGuide(key, summary);
      assert.deepEqual(guided.guide_priority?.talent_priority, order, key);
      const { normal, skill, burst } = target(guided).talents;
      assert.deepEqual([normal, skill, burst], levels, key);
    }
  });

  it("name real talents, once each, and rank every one they raise", () => {
    assert.ok(KEYS.length > 0);
    for (const [
      key,
      { order, main = [], useful = [], sources },
    ] of TALENT_GUIDES) {
      const raised = [...main, ...useful];
      assert.ok(sources.length > 0, key);
      for (const slot of [...order, ...raised]) {
        assert.ok(SLOTS.includes(slot), `${key} ${slot}`);
      }
      assert.equal(new Set(order).size, order.length, key);
      assert.equal(new Set(raised).size, raised.length, key);
      for (const slot of raised) assert.ok(order.includes(slot), key);
    }
  });

  it("only ever raise a target", () => {
    const random = prng(48);
    let raisedCount = 0;
    for (let run = 0; run < 4000; run++) {
      const key = pick(random, KEYS);
      const guide = TALENT_GUIDES.get(key)!;
      const plain = sims(random, key);
      const before = target(plain);
      const after = target(withTalentGuide(key, plain));
      const at = `run ${run} ${key}`;

      assert.ok(after.level >= before.level, at);
      assert.ok(after.ascension >= before.ascension, at);
      for (const slot of SLOTS) {
        const min = guide.main?.includes(slot)
          ? MAIN_TALENT_MIN
          : guide.useful?.includes(slot)
            ? USEFUL_TALENT_MIN
            : 1;
        const field = CONFIG_KEY[slot];
        assert.equal(
          after.talents[field],
          Math.max(before.talents[field], min),
          `${at} ${slot}`,
        );
        if (after.talents[field] > before.talents[field]) raisedCount += 1;
      }
    }
    assert.ok(raisedCount > 1000, `only ${raisedCount} raised`);
  });

  it("leave characters without a guide alone", () => {
    const summary = sims(prng(1), "Nobody");
    assert.equal(withTalentGuide("Nobody", summary), summary);
    assert.equal(withTalentGuide("Nahida", null), null);
  });

  it("keep Nahida's Skill at 8 when the sims drop it to negligible", () => {
    const summary = sims(prng(2), "Nahida", {
      auto: "negligible",
      skill: "negligible",
      burst: "negligible",
    });
    summary.talent_crown_importance = undefined;
    assert.equal(target(summary).talents.skill, 1);
    assert.equal(target(withTalentGuide("Nahida", summary)).talents.skill, 8);
  });

  it("never change goals that already exist", () => {
    const random = prng(2026);
    let added = 0;
    for (let run = 0; run < 600; run++) {
      const keys = KEYS.filter(() => random.int(2) === 0);
      const catalog = catalogOf(KEYS);
      const goals = [
        ...keys.map((key) =>
          createCharacterGoal(key, {
            target: {
              level: 70,
              ascension: 4,
              talents: {
                normal: 1 + random.int(6),
                skill: 1 + random.int(6),
                burst: 1 + random.int(6),
              },
            },
          }),
        ),
        createWeaponGoal(11401),
      ];
      const state = { ...emptyGoalsState(), goals };
      const stored = structuredClone(goals);
      const builds = new Map(
        KEYS.map((key) => [key, withTalentGuide(key, sims(random, key))]),
      );

      const step = { kind: "skill", current: 1, target: 8 } as const;
      const rows: AuditSuggestionRow[] = KEYS.map((nameId) => ({
        nameId,
        weaponKey: null,
        builds: builds.get(nameId)!,
        grade: {
          bucket: "needs_work",
          complete: true,
          axes: { weapon: true, set: true, mains: true, progress: false },
          gaps: ["progress"],
          adviceSteps: [step],
          goals: [step],
          advice: [],
          priority: 1,
          ungradedReason: null,
        },
      }));
      const audit = appendAuditSuggestions(state, catalog, rows, {
        owned: [],
        weapons: null,
      });
      assert.deepEqual(
        audit.state.goals.filter(({ id }) => stored.some((g) => g.id === id)),
        stored,
        `audit, run ${run}`,
      );
      added += audit.added;

      const item = pick(random, KEYS);
      const suggested = target(builds.get(item)!);
      const edit = applyGoalEdit(
        state,
        {
          edit: "add",
          kind: "character",
          item,
          // Sometimes an id that is already there: an add sent twice.
          id: random.int(3) === 0 ? pick(random, goals).id : `new-${run}`,
        },
        { catalog, owned: [], weapons: [], suggested },
      );
      if (edit.status === "ok") {
        assert.deepEqual(
          edit.state.goals.filter(({ id }) => stored.some((g) => g.id === id)),
          stored,
          `desktop app, run ${run}`,
        );
      }
      assert.deepEqual(goals, stored, `in place, run ${run}`);
    }
    assert.ok(added > 1000, `only ${added} added`);
  });

  it("order talents by the guide, then by the sims", () => {
    const summary = sims(prng(3), "KukiShinobu", {
      auto: "negligible",
      skill: "negligible",
      burst: "negligible",
    });
    summary.talent_importance!.auto = drop(1, "negligible");
    summary.talent_importance!.burst = drop(9, "solid");
    assert.deepEqual(talentOrder(withTalentGuide("KukiShinobu", summary)), [
      "skill",
      "burst",
      "auto",
    ]);
    assert.equal(talentOrder(summary)[0], "burst");
    assert.deepEqual(talentOrder(null), SLOTS);
  });
});
