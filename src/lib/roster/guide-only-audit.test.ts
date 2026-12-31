/**
 * Grading characters without sims from their guide (ADR-0041, ADR-0048).
 *
 * The rule, on random gear: a set or main stat passes exactly when the guide
 * or the game recommends it, judged by the guide's build that fits best, rolls
 * never flag anyone, and nothing changes for a character we have sims for.
 *
 * Run: pnpm exec tsx --test src/lib/roster/guide-only-audit.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fillHalves,
  mainStatOptions,
  recommendedSets,
} from "../characters/character-builds.ts";
import type { CharacterOwned, InventoryArtifact } from "../definitions.ts";
import {
  ensureBaseStatData,
  loadArtifactGuides,
} from "../equipment/equipment-data.ts";
import { gradedSummaries } from "../server/character-summary.ts";
import { TALENT_GUIDES } from "../server/talent-guides.ts";
import { prng } from "../testing/prng.ts";
import { MAIN_OK_MAX_RANK } from "./account-build-grade.ts";
import { gradeAuditRoster, needsBuildWork } from "./audit-grades.ts";
import { INVENTORY_ARTIFACT_SLOTS } from "./roster-build-card.ts";

const guides = await loadArtifactGuides();
await ensureBaseStatData();

/** Guided characters our sims don't have yet. */
const UNSIMMED = [
  "Mitya",
  "Valeriy",
  "Anastasya",
  "Danica",
  "Vesna",
  "Lohen",
  "Nefer",
  "Venti",
  "Iansan",
  "Cyno",
  "Klee",
  "YumemizukiMizuki",
];
const noSims = gradedSummaries({});

const MAINS = {
  sands: ["hp_", "atk_", "def_", "eleMas", "enerRech_"],
  goblet: ["hp_", "atk_", "def_", "eleMas", "cryo_dmg_", "physical_dmg_"],
  circlet: ["hp_", "atk_", "def_", "eleMas", "critRate_", "critDMG_", "heal_"],
} as const;
const SLOTS = ["sands", "goblet", "circlet"] as const;

type Gear = { setBySlot: string[]; mains: string[] };

function owned(key: string, talent: number): CharacterOwned {
  return {
    name_id: key,
    name: key,
    isOwned: true,
    progress: {
      level: 90,
      ascension: 6,
      constellation: 0,
      talents: { normal: talent, skill: talent, burst: talent },
      weapon: null,
    },
  } as CharacterOwned;
}

function artifacts(location: string, { setBySlot, mains }: Gear) {
  return INVENTORY_ARTIFACT_SLOTS.map((slotKey, i): InventoryArtifact => ({
    location,
    setKey: setBySlot[i]!,
    slotKey,
    mainStatKey: ["hp", "atk", ...mains][i]!,
    level: 20,
    rarity: 5,
    lock: false,
    substats: [{ key: "def", value: 19 }],
  }));
}

function audit(key: string, gear: Gear, talent = 10, withGuides = true) {
  const [row] = gradeAuditRoster({
    roster: [owned(key, talent)],
    weapons: [],
    artifacts: artifacts(key, gear),
    summaryFor: (k) => noSims[k] ?? null,
    summaryError: false,
    guides: withGuides ? guides : undefined,
    resolvers: {},
  });
  return row!;
}

describe("characters without sims", () => {
  it("are graded once they have a talent guide, and only then", () => {
    for (const key of UNSIMMED) assert.ok(noSims[key], key);
    for (const key of Object.keys(noSims)) assert.ok(TALENT_GUIDES.has(key));
    // The game recommends artifacts for her, but nobody wrote a guide.
    assert.equal(noSims.Linnea, undefined);
    const linnea = { ...noSims.Mitya!, key: "Linnea" };
    assert.ok(gradedSummaries({ Linnea: linnea }).Linnea);
  });

  it("pass exactly what the guide or the game recommends", () => {
    const random = prng(41);
    const seen = {
      setOk: 0,
      setBad: 0,
      mainBad: 0,
      clean: 0,
      usable: 0,
      second: 0,
    };
    for (let run = 0; run < 6000; run++) {
      const key = UNSIMMED[random.int(UNSIMMED.length)]!;
      const builds = noSims[key]!;
      const all = guides.get(key)!.builds;
      const build = all[random.int(all.length)]!;
      const names = [
        ...[...build.sets, ...recommendedSets(builds)].flatMap((s) =>
          "halves" in s ? s.halves.flat() : [s.key],
        ),
        "Berserker",
        "BlizzardStrayer",
      ];
      const any = () => names[random.int(names.length)]!;
      const [a, b] = [any(), any()];
      const setBySlot =
        random.int(2) === 0 ? [a, a, a, a, b] : [a, a, b, b, any()];
      const allowed = (
        slot: (typeof SLOTS)[number],
        from = build,
      ): string[] => [
        ...from[slot],
        ...mainStatOptions(builds, slot, {
          limit: MAIN_OK_MAX_RANK,
          onFavonius: false,
          onCritRateSet: false,
        }),
      ];
      const mains = SLOTS.map((slot) => {
        const pool = random.int(3) === 0 ? MAINS[slot] : allowed(slot);
        return pool[random.int(pool.length)]!;
      });

      const count = (k: string) => setBySlot.filter((s) => s === k).length;
      const judged = all.map((from) => {
        const worn = [...from.sets, ...recommendedSets(builds)].filter((s) =>
          "halves" in s
            ? !!fillHalves(s.halves, (k) => count(k) >= 2)
            : count(s.key) >= s.count,
        );
        const setOk = worn.length > 0;
        return {
          setOk,
          usable: setOk && worn.every((s) => s.fallback),
          wrong: SLOTS.filter(
            (slot, i) => !allowed(slot, from).includes(mains[i]!),
          ),
        };
      });
      // Passing beats failing, then the set, then a better set, then mains.
      const cost = ({ setOk, usable, wrong }: (typeof judged)[number]) =>
        (setOk && wrong.length === 0 ? 0 : 1000) +
        (setOk ? 0 : 100) +
        (usable ? 10 : 0) +
        wrong.length;
      const least = Math.min(...judged.map(cost));
      const best = judged.filter((j) => cost(j) === least);
      const { setOk, usable } = best[0]!;
      if (cost(judged[0]!) > least) seen.second++;

      const row = audit(key, { setBySlot, mains });
      const result = row.artifacts!;
      const at = `run ${run} ${key} ${setBySlot} ${mains}`;
      assert.equal(result.guideOnly, true, at);
      assert.equal(result.set.ok, setOk, at);
      assert.equal(!!result.set.fallback, usable, at);
      if (usable) seen.usable++;
      const slots = result.mains.map((m) => m.slot).join();
      const wrong = best.find((j) => j.wrong.join() === slots)?.wrong;
      assert.ok(wrong, `${at}: ${slots}`);
      assert.equal(result.rolls?.worthFixing ?? "low", "low", at);
      assert.equal(needsBuildWork(row), !setOk || wrong.length > 0, at);
      seen[setOk ? "setOk" : "setBad"]++;
      if (wrong.length > 0) seen.mainBad++;
      if (setOk && wrong.length === 0) seen.clean++;
    }
    for (const [name, n] of Object.entries(seen))
      assert.ok(n > 200, `${name} ${n}`);
  });

  it("don't expect a piece's main stat among its substats", () => {
    const { rolls } = audit("Valeriy", {
      setBySlot: Array<string>(5).fill("NoblesseOblige"),
      mains: ["enerRech_", "atk_", "atk_"],
    }).artifacts!;
    // The best set possible: four useful lines and five upgrades a piece,
    // less where the main stat takes a line.
    const useful = Object.keys(rolls!.weights);
    const most = ["hp", "atk", "atk_", "atk_", "atk_"].map(
      (main) => Math.min(4, useful.filter((k) => k !== main).length) + 5,
    );
    assert.equal(
      rolls!.max,
      most.reduce((a, b) => a + b, 0),
      useful.join(),
    );
  });

  it("need work while a main talent is below 8", () => {
    const good: Gear = {
      setBySlot: Array<string>(5).fill("HeartOfTheFurnace"),
      mains: ["eleMas", "eleMas", "critRate_"],
    };
    const low = audit("Mitya", good, 6);
    assert.deepEqual(low.grade.adviceSteps, [
      { kind: "skill", current: 6, target: 8 },
    ]);
    assert.equal(audit("Mitya", good, 8).grade.bucket, "built_well");
  });
});

it("a guide still only adds picks where sims have an opinion", () => {
  const builds = {
    ...noSims.Mitya!,
    main_stats: { sands: [{ key: "atk_", teams: 5 }], goblet: [], circlet: [] },
  } as unknown as NonNullable<(typeof noSims)[string]>;
  const [row] = gradeAuditRoster({
    roster: [owned("Mitya", 10)],
    weapons: [],
    artifacts: artifacts("Mitya", {
      setBySlot: Array<string>(5).fill("Berserker"),
      mains: ["atk_", "hp_", "hp_"],
    }),
    summaryFor: () => builds,
    summaryError: false,
    guides,
    resolvers: {},
  });
  assert.equal(row!.artifacts!.guideOnly, undefined);
  assert.equal(row!.artifacts!.needsAttention, false);
});

it("without a guide, the game's picks alone never fail gear", () => {
  const gear: Gear = {
    setBySlot: Array<string>(5).fill("Berserker"),
    mains: ["def_", "def_", "def_"],
  };
  assert.equal(audit("Mitya", gear).artifacts!.needsAttention, true);
  const bare = audit("Mitya", gear, 10, false).artifacts!;
  assert.equal(bare.needsAttention, false);
});
