/**
 * Separate builds (ADR-0051).
 *
 * The rule, for random sims and rosters: everything shown or asked for in one
 * build comes from that build's sims and guides, never from another's or from
 * the mix, and the Audit, the planner, the companion and the Builds tab all
 * use the build of the worn gear. A character with one build is untouched.
 *
 * Run: pnpm exec tsx --test src/lib/server/separate-builds.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { appBuilds } from "../characters/app-builds.ts";
import { buildGuide, buildSummary } from "../characters/build-summary.ts";
import type {
  Character,
  CharacterOwned,
  InventoryArtifact,
} from "../definitions.ts";
import {
  ensureBaseStatData,
  ensureEquipmentData,
  loadArtifactGuides,
} from "../equipment/equipment-data.ts";
import { plannerTargetFromBuilds } from "../planner/planner-targets.ts";
import { auditArtifacts } from "../roster/artifact-audit.ts";
import type { GuideBuild } from "../roster/artifact-guides.ts";
import { gradeAuditRoster } from "../roster/audit-grades.ts";
import { rosterBuildViewFromOwned } from "../roster/roster-build-card.ts";
import { wornBuildId, wornSummary } from "../roster/worn-build.ts";
import { prng } from "../testing/prng.ts";
import type { CalculatorGoal } from "../types/calculator-goals.ts";
import type {
  BuildSummary,
  CharacterIndex,
  ImportanceImpactTier,
} from "../types/investment.ts";
import type { UpgradeCostsCatalog } from "../types/upgrade-costs.ts";
import { SEPARATE_BUILDS, withBuilds } from "./build-summaries.ts";
import { gradedSummaries, liveCharacterSummary } from "./character-summary.ts";
import { saveGoalEdit, type GoalEditSources } from "./goal-edit.ts";
import { syncAudit, readAudit } from "./sync-audit.ts";
import { syncCharacters } from "./sync-characters.ts";
import { TALENT_GUIDES } from "./talent-guides.ts";
import { WEAPON_GUIDES } from "./weapon-guides.ts";

await Promise.all([ensureEquipmentData(), ensureBaseStatData()]);
const guides = await loadArtifactGuides();

const KEYS = [...SEPARATE_BUILDS.keys()];
const TIERS: ImportanceImpactTier[] = [
  "exceptional",
  "high",
  "solid",
  "modest",
  "negligible",
];
/** The game's ids where they differ from the GOOD key. */
const NAME_IDS: Record<string, string> = {
  RaidenShogun: "Shougun",
  YumemizukiMizuki: "Mizuki",
};
const nameId = (key: string) => NAME_IDS[key] ?? key;
const NAMES: Record<string, string> = {
  RaidenShogun: "Raiden Shogun",
  YumemizukiMizuki: "Yumemizuki Mizuki",
};

type Random = ReturnType<typeof prng>;
const pick = <T>(random: Random, from: readonly T[]) =>
  from[random.int(from.length)]!;

/** Sims whose every number and key carries `tag`, so a leak shows. */
function sims(random: Random, tag: string) {
  const pct = 1 + random.int(20) + random.next();
  const row = () => ({
    teams: 1 + random.int(5),
    mean_pct_drop: pct,
    median_pct_drop: pct,
    min_pct_drop: pct,
    max_pct_drop: pct,
    tier: pick(random, TIERS),
  });
  return {
    weapons: [{ key: `Weapon${tag}`, teams: 2 }],
    sets: [{ key: `Set${tag}`, count: 4, teams: 2 }],
    main_stats: { sands: [], goblet: [], circlet: [] },
    talent_importance: {
      teams: 2,
      auto: row(),
      skill: row(),
      burst: row(),
      priority: ["skill", "burst", "auto"] as const,
    },
    ...(random.int(4) ? { level_importance: row() } : {}),
    vertical_importance: {
      constellations: random.int(3)
        ? [{ cons: 1, tag, mean_pct_gain: pct }]
        : [],
      sig_weapons: [],
    },
  };
}

/** A summary as the CDN has it, before or after the first per-build upload. */
function cdn(random: Random, key: string): CharacterIndex {
  const ids = SEPARATE_BUILDS.get(key)?.map(({ id }) => id) ?? [];
  const uploaded = random.int(3) > 0;
  return liveCharacterSummary({
    key,
    ...sims(random, "Mixed"),
    ...(uploaded
      ? {
          builds: ids
            .filter(() => random.int(3) > 0)
            .map((id) => ({ id, ...sims(random, `<${id}>`) })),
        }
      : {}),
  } as unknown as CharacterIndex)!;
}

const SLOTS = ["flower", "plume", "sands", "goblet", "circlet"] as const;

/** Five pieces of one of the guide's builds. */
function wear(
  random: Random,
  key: string,
  build: GuideBuild,
): InventoryArtifact[] {
  const singles = build.sets.flatMap((set) => ("key" in set ? [set.key] : []));
  const setKey = pick(random, singles);
  return SLOTS.map((slotKey) => ({
    setKey,
    slotKey,
    level: 20,
    rarity: 5,
    lock: false,
    location: key,
    mainStatKey:
      slotKey === "flower"
        ? "hp"
        : slotKey === "plume"
          ? "atk"
          : pick(random, build[slotKey]),
    substats: ["eleMas", "critRate_", "enerRech_"]
      .filter(() => random.int(2))
      .map((key) => ({ key, value: 5 + random.int(20) })),
  }));
}

const promotes = [20, 40, 50, 60, 70, 80, 90].map(
  (unlockMaxLevel, promoteLevel) => ({
    promoteLevel,
    unlockMaxLevel,
    mora: 0,
    items: [],
  }),
);
const catalog = {
  characters: KEYS.map((key) => ({
    name_id: nameId(key),
    name: NAMES[key] ?? key,
    promotes,
  })),
  weapons: [],
} as unknown as UpgradeCostsCatalog;

describe("separate builds", () => {
  it("have an id and a name for every build of whoever has several", () => {
    assert.deepEqual([...KEYS].sort(), [
      "Cyno",
      "Mavuika",
      "RaidenShogun",
      "YumemizukiMizuki",
    ]);
    for (const [key, { builds }] of guides) {
      const ids = builds.map(({ id }) => id);
      if (builds.length === 1) assert.equal(ids[0], undefined, key);
      else {
        assert.ok(ids.every(Boolean), key);
        assert.equal(new Set(ids).size, ids.length, key);
        assert.equal(SEPARATE_BUILDS.get(key)?.length, builds.length, key);
      }
    }
    // A guide for a build that doesn't exist would never show.
    for (const [key, { builds }] of [...TALENT_GUIDES, ...WEAPON_GUIDES]) {
      const known = SEPARATE_BUILDS.get(key)?.map(({ id }) => id) ?? [];
      for (const id of Object.keys(builds ?? {}))
        assert.ok(known.includes(id), `${key} ${id}`);
    }
  });

  it("split a weapon guide without losing or adding a weapon", () => {
    for (const [key, { weapons, builds }] of WEAPON_GUIDES) {
      assert.equal(!!builds, SEPARATE_BUILDS.has(key), key);
      if (!builds) continue;
      assert.equal(
        Object.keys(builds).length,
        SEPARATE_BUILDS.get(key)!.length,
      );
      const all = new Map(weapons.map((w) => [w.key, !!w.fallback]));
      const listed = new Set<string>();
      for (const list of Object.values(builds)) {
        const flags = list.map((w) => !!w.fallback);
        assert.deepEqual(flags, [...flags].sort(), key);
        assert.equal(new Set(list.map((w) => w.key)).size, list.length, key);
        for (const w of list) {
          assert.equal(all.get(w.key), !!w.fallback, `${key} ${w.key}`);
          listed.add(w.key);
        }
      }
      assert.deepEqual([...listed].sort(), [...all.keys()].sort(), key);
    }
  });

  it("only ever hold their own numbers and guides", () => {
    const random = prng(51);
    const seen = { sims: 0, none: 0 };
    for (let run = 0; run < 600; run++) {
      const key = pick(random, KEYS);
      const raw = cdn(random, key);
      const summary = gradedSummaries({ [key]: raw })[key]!;
      const named = SEPARATE_BUILDS.get(key)!;
      assert.deepEqual(
        summary.builds?.map(({ id, name }) => ({ id, name })),
        named,
      );
      for (const { id } of named) {
        const one = buildSummary(summary, id);
        const own = raw.builds?.find((b) => b.id === id);
        const text = JSON.stringify(one);
        assert.ok(!text.includes("Mixed"), text);
        for (const other of named)
          if (other.id !== id) assert.ok(!text.includes(`<${other.id}>`), text);
        assert.equal(one.builds, undefined);
        assert.deepEqual(one.weapons, own?.weapons ?? []);
        for (const part of [
          "talent_importance",
          "level_importance",
          "vertical_importance",
        ] as const)
          assert.deepEqual(one[part], own?.[part], `${key} ${id} ${part}`);
        assert.deepEqual(
          one.guide_weapons,
          WEAPON_GUIDES.get(key)?.builds?.[id],
        );
        seen[own ? "sims" : "none"]++;
      }
    }
    for (const [name, n] of Object.entries(seen)) assert.ok(n > 200, name);
  });

  it("leave every other character and the mixed numbers alone", () => {
    const random = prng(52);
    const others = [...TALENT_GUIDES.keys()].filter((k) => !KEYS.includes(k));
    for (let run = 0; run < 300; run++) {
      const key = pick(random, others);
      const raw = cdn(random, key);
      const { builds: stray, ...plain } = raw;
      if (stray) assert.deepEqual(withBuilds(key, raw), plain);
      else assert.equal(withBuilds(key, raw), raw);
      const summary = gradedSummaries({ [key]: raw })[key]!;
      assert.equal(summary.builds, undefined);
      assert.equal(buildSummary(summary, "burst"), summary);
      const guide = guides.get(key);
      assert.equal(buildGuide(guide, undefined), guide);

      const split = pick(random, KEYS);
      const mixed = cdn(random, split);
      const { builds: _, ...rest } = gradedSummaries({ [split]: mixed })[
        split
      ]!;
      const { builds: __, ...before } = mixed;
      for (const part of Object.keys(before) as (keyof typeof before)[])
        assert.deepEqual(rest[part], before[part]);
    }
  });

  it("drop a malformed build instead of failing", () => {
    const summary = liveCharacterSummary({
      key: "Mavuika",
      ...sims(prng(1), "Mixed"),
      builds: [null, 3, { id: "on-field" }, { weapons: [], sets: [] }],
    } as unknown as CharacterIndex)!;
    assert.deepEqual(summary.builds, []);
    assert.equal(withBuilds("Mavuika", summary)!.builds!.length, 2);
  });

  it("give the Audit, the planner and the companion the worn build's targets", async () => {
    const random = prng(53);
    const picked = new Map<string, number>();
    for (let run = 0; run < 250; run++) {
      const key = pick(random, KEYS);
      const id = nameId(key);
      const summary = gradedSummaries({ [key]: cdn(random, key) })[key]!;
      const guide = guides.get(key)!;
      const artifacts = random.int(8)
        ? wear(random, key, pick(random, guide.builds))
        : [];
      const row = {
        name_id: id,
        name: NAMES[key] ?? key,
        released_at: "2020-09-28",
      } as unknown as Character;
      const character = {
        ...row,
        isOwned: true,
        progress: {
          level: 20,
          ascension: 1,
          constellation: 0,
          talents: { normal: 1, skill: 1, burst: 1 },
          weapon: null,
        },
      } as unknown as CharacterOwned;
      const gear = { roster: [character], weapons: [], artifacts, guides };

      // The rule read literally: the audit's own pick, else the first build.
      const audit = auditArtifacts({
        view: rosterBuildViewFromOwned(character, [], artifacts),
        levelsKnown: true,
        guide,
        builds: summary,
      });
      const worn = audit?.buildId ?? guide.builds[0]!.id!;
      assert.equal(wornBuildId(summary, id, gear), audit?.buildId ?? null);
      const own = buildSummary(summary, worn);
      const target = plannerTargetFromBuilds(own, promotes);
      picked.set(`${key} ${worn}`, (picked.get(`${key} ${worn}`) ?? 0) + 1);

      assert.deepEqual(wornSummary(summary, id, gear), own);
      for (const artifactChecks of [true, false]) {
        const [graded] = gradeAuditRoster({
          ...gear,
          artifactChecks,
          summaryFor: () => summary,
          summaryError: false,
          resolvers: {},
        });
        const goals = Object.fromEntries(
          graded!.grade.goals.map((goal) => [goal.kind, goal.target]),
        );
        assert.equal(goals.level, target.level);
        assert.deepEqual(
          { normal: goals.normal, skill: goals.skill, burst: goals.burst },
          target.talents,
        );
        if (artifactChecks)
          assert.equal(graded!.artifacts?.buildId, audit?.buildId);
      }

      let stored: CalculatorGoal[] = [];
      const table = (data: () => unknown) => ({
        read: async () => ({ data: data(), rev: "r", error: null }),
      });
      const sources: GoalEditSources = {
        goals: {
          ...table(() => stored),
          write: async (_user, columns) => {
            stored = columns.goals as CalculatorGoal[];
            return { status: "written", rev: "r" };
          },
        },
        roster: {
          read: async (_user, column) => ({
            data:
              column === "roster"
                ? [{ ...character }]
                : column === "artifacts"
                  ? artifacts
                  : [],
            rev: "r",
            error: null,
          }),
        },
        catalog: async () => catalog,
        characters: async () => [row],
        builds: async () => summary,
        audit: () => assert.fail("not read"),
      };
      await saveGoalEdit(sources, {
        userId: "u",
        edit: { edit: "add", id: "a", kind: "character", item: id },
      });
      const goal = stored[0];
      assert.ok(goal?.kind === "character");
      assert.deepEqual(goal.target.talents, target.talents);
      assert.equal(goal.target.level, Math.max(20, target.level));

      const app = await syncAudit(
        {
          goals: sources.goals,
          catalog: sources.catalog,
          audit: (user) =>
            readAudit(
              {
                roster: sources.roster,
                characters: sources.characters,
                ignored: { ...sources.goals, ...table(() => []) },
                index: async () => ({ characters: { [key]: summary } }),
                tierList: () => Promise.reject(new Error("no usage")),
              },
              user,
            ),
        },
        "u",
      );
      const shown = [...app.data!.buildNext, ...app.data!.onTrack][0]!;
      assert.deepEqual(
        Object.fromEntries(shown.talents.map((t) => [t.kind, t.target])),
        target.talents,
      );

      const list = await syncCharacters(
        { ...sources, summaries: async () => () => summary },
        "u",
      );
      const listed = list.data!.characters[0]!.goals[0]!;
      assert.equal(listed.build, audit?.buildId);
      assert.equal("build" in listed, artifacts.length > 0);
      const suggested = listed.suggested ?? "";
      if (target.talents.skill > 1)
        assert.match(suggested, new RegExp(`${target.talents.skill}`));
    }
    // Every build is reachable from gear, or the switch would be the only way.
    const every = [...SEPARATE_BUILDS.values()].flat();
    assert.equal(picked.size, every.length, JSON.stringify([...picked]));
  });

  it("tell the app the worn build only for owned characters with several", async () => {
    const random = prng(57);
    const seen = { build: 0, bare: 0, notOwned: 0, single: 0 };
    const all = [...KEYS, "Nahida", "Xilonen"];
    const rows = all.map(
      (key) =>
        ({
          name_id: nameId(key),
          name: NAMES[key] ?? key,
          released_at: "2020-09-28",
        }) as unknown as Character,
    );
    for (let run = 0; run < 100; run++) {
      const summaries = gradedSummaries(
        Object.fromEntries(all.map((key) => [key, cdn(random, key)])),
      );
      // Every fourth player owns none of the characters with several builds.
      const owns = (key: string) =>
        KEYS.includes(key) ? run % 4 > 0 && random.int(3) > 0 : true;
      const roster = rows.flatMap(({ name_id }, i) =>
        owns(all[i]!)
          ? [
              {
                name_id,
                isOwned: true,
                progress: {
                  level: 20,
                  ascension: 1,
                  constellation: 0,
                  talents: { normal: 1, skill: 1, burst: 1 },
                  weapon: null,
                },
              },
            ]
          : [],
      );
      // Gear can be on someone the roster lacks: that still says nothing.
      const artifacts = all.flatMap((key) =>
        random.int(3)
          ? wear(random, key, pick(random, guides.get(key)!.builds))
          : [],
      );
      const reads: string[] = [];
      const { data } = await syncCharacters(
        {
          roster: {
            read: async (_user, column) => {
              reads.push(column);
              return {
                data: { roster, artifacts }[column as string] ?? [],
                rev: "r",
                error: null,
              };
            },
          },
          catalog: async () =>
            ({
              characters: rows.map((row) => ({ ...row, promotes })),
              weapons: [],
            }) as unknown as UpgradeCostsCatalog,
          characters: async () => rows,
          summaries: async () => (key) => summaries[key] ?? null,
        },
        "u",
      );
      assert.deepEqual(reads.sort(), ["artifacts", "roster", "weapons"]);
      for (const [i, key] of all.entries()) {
        const goal = data!.characters.find((c) => c.id === rows[i]!.name_id)!
          .goals[0]!;
        const owned = roster.some((r) => r.name_id === rows[i]!.name_id);
        const geared = artifacts.some((piece) => piece.location === key);
        const at = `run ${run}, ${key}`;
        if (KEYS.includes(key) && owned && geared) {
          assert.ok(
            SEPARATE_BUILDS.get(key)!.some(({ id }) => id === goal.build),
            at,
          );
          seen.build++;
        } else {
          assert.ok(!("build" in goal), at);
          seen[!KEYS.includes(key) ? "single" : owned ? "bare" : "notOwned"]++;
        }
      }
    }
    for (const [name, n] of Object.entries(seen)) assert.ok(n > 50, name);
  });

  it("send the app each build beside the mix it already reads", () => {
    const random = prng(54);
    const kit = {
      title: "",
      rarity: 5,
      skills: [],
      constellations: [],
    } as unknown as Parameters<typeof appBuilds>[0];
    for (let run = 0; run < 200; run++) {
      const key = pick(random, KEYS);
      const guide = guides.get(key)!;
      const summary = gradedSummaries({ [key]: cdn(random, key) })[key]!;
      const { builds: _, ...mixed } = summary;
      const { separateBuilds, ...rest } = appBuilds(kit, summary, guide);
      assert.deepEqual(rest, appBuilds(kit, mixed, guide));
      assert.deepEqual(
        separateBuilds,
        SEPARATE_BUILDS.get(key)!.map(({ id, name }) => ({
          id,
          name,
          ...appBuilds(kit, buildSummary(summary, id), buildGuide(guide, id))
            .builds,
        })),
      );
      assert.ok(
        !(
          "separateBuilds" in
          appBuilds(kit, { ...summary, upToDate: false }, guide)
        ),
      );
    }
  });

  it("judge worn gear by each build's own sims and guide", () => {
    const random = prng(55);
    const seen = { first: 0, other: 0, noSims: 0 };
    for (let run = 0; run < 1500; run++) {
      const key = pick(random, KEYS);
      const guide = guides.get(key)!;
      const setsOf = (build: GuideBuild) =>
        build.sets.flatMap((set) => ("key" in set ? [set.key] : []));
      const every = guide.builds.flatMap(setsOf);
      const simmed = guide.builds.filter(() => random.int(3) > 0);
      const simSet = new Map(
        simmed.map(({ id }) => [id!, pick(random, every)] as const),
      );
      const gearSims = (build: GuideBuild, set: string) => ({
        ...sims(random, ""),
        sets: [{ key: set, count: 4, teams: 2 }],
        // Poor substats get flagged, which only a simmed build can be.
        artifact_importance: { teams: 2, mean_pct_gain: 13, tier: "high" },
        high_substat_rolls_liquid: {
          teams: 2,
          ranked: [
            { key: "critDMG_", mean: 10 },
            { key: "eleMas", mean: 10 },
          ],
        },
        stat_recommendations: {
          mode: "delta",
          delta_stats: [{ key: "critDMG_", mean_delta: 8, teams_positive: 2 }],
          teams: 2,
        },
        main_stats: Object.fromEntries(
          SLOTS.slice(2).map((slot) => [
            slot,
            build[slot as "sands"].map((stat) => ({ key: stat, teams: 2 })),
          ]),
        ),
      });
      const summary = gradedSummaries({
        [key]: {
          key,
          // The mix takes any set, so judging by it picks the first build.
          ...sims(random, ""),
          sets: every.map((set) => ({ key: set, count: 4, teams: 2 })),
          builds: simmed.map((build) => ({
            id: build.id,
            ...gearSims(build, simSet.get(build.id!)!),
          })),
        } as unknown as CharacterIndex,
      })[key]!;
      const worn = wear(random, key, {
        ...pick(random, guide.builds),
        sands: pick(random, guide.builds).sands,
        goblet: pick(random, guide.builds).goblet,
        circlet: pick(random, guide.builds).circlet,
      });
      const audit = auditArtifacts({
        view: rosterBuildViewFromOwned(
          {
            name_id: nameId(key),
            name: NAMES[key] ?? key,
            isOwned: true,
            progress: { level: 90, ascension: 6, constellation: 0 },
          } as unknown as CharacterOwned,
          [],
          worn,
        ),
        levelsKnown: true,
        guide,
        builds: summary,
      })!;

      // The rule read literally: a build the gear fits, else the closest
      // set, then main stats. Substats and missing sims never decide.
      const set = worn[0]!.setKey;
      const stat = (slot: string) =>
        worn.find((piece) => piece.slotKey === slot)!.mainStatKey;
      const fit = guide.builds.map((build) => {
        const listed = build.sets.find((s) => "key" in s && s.key === set);
        const banned = build.avoid.some(
          (rule) => rule.part === "sets" && rule.keys.includes(set),
        );
        const simmedSet = simSet.get(build.id!) === set;
        const accepts = !banned && (!!listed || simmedSet);
        const wrong = (["sands", "goblet", "circlet"] as const).filter(
          (slot) => !build[slot].includes(stat(slot)),
        ).length;
        const last = accepts && !simmedSet && !!listed?.fallback;
        if (accepts && !wrong) return last ? 1 : 0;
        return (accepts ? 10 : 100) + (last ? 10 : 0) + wrong;
      });
      const best = fit.indexOf(Math.min(...fit));
      const expected = guide.builds[best]!;
      assert.equal(audit.buildId, expected.id, `${key} ${set} ${fit}`);
      assert.equal(audit.set.ok, fit[best]! < 100, `${key} ${set}`);
      if (best) seen.other++;
      else seen.first++;
      if (!simSet.has(expected.id!)) seen.noSims++;
    }
    for (const [name, n] of Object.entries(seen)) assert.ok(n > 200, name);
  });

  it("leave out the game's picks, which don't say which build they're for", () => {
    const game_build = {
      sets: [{ key: "EmblemOfSeveredFate", count: 4 }],
      main_stats: { sands: ["enerRech_"], goblet: [], circlet: [] },
      substats: ["enerRech_"],
    };
    for (const key of KEYS) {
      const summary = withBuilds(key, { ...cdn(prng(56), key), game_build })!;
      assert.equal(summary.game_build, game_build);
      for (const { id } of SEPARATE_BUILDS.get(key)!)
        assert.equal(buildSummary(summary, id).game_build, undefined);
    }
  });

  it("ask a Hyperbloom Raiden for Skill 6 and Burst 1", () => {
    const summary = gradedSummaries({})["RaidenShogun"]!;
    const talents = (id: string) =>
      plannerTargetFromBuilds(buildSummary(summary, id), promotes).talents;
    assert.deepEqual(talents("hyperbloom"), { normal: 1, skill: 6, burst: 1 });
    assert.deepEqual(talents("burst"), { normal: 1, skill: 6, burst: 8 });
  });
});
