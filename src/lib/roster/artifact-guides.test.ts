import assert from "node:assert/strict";
import { it } from "node:test";
import { gearGoals } from "./gear-goals.ts";
import { prng } from "../testing/prng.ts";
import {
  ensureBaseStatData,
  ensureEquipmentData,
  loadArtifactGuides,
} from "../equipment/equipment-data.ts";
import { computeRosterSheetStats } from "../equipment/build-stats.ts";
import sets from "../data/artifact-sets.json" with { type: "json" };
import bases from "../data/character-bases.json" with { type: "json" };
import stats from "../data/artifact-main-stats.json" with { type: "json" };
import { toGoodKey } from "../utils.ts";
import type { CharacterIndex } from "../types/investment.ts";
import type {
  CharacterOwned,
  InventoryArtifact,
  InventorySubstat,
} from "../definitions.ts";
import {
  rosterBuildViewFromOwned,
  INVENTORY_ARTIFACT_SLOTS,
} from "./roster-build-card.ts";
import { auditArtifacts, AVG_ROLL, artifactChips } from "./artifact-audit.ts";
import {
  gradeAuditRoster,
  buildNextRows,
  onTrackRows,
} from "./audit-grades.ts";
import { loadAuditGrades } from "../app/audit-grades.ts";
import { auditFilterCounts, splitIgnored } from "./audit-view.ts";
import {
  labelTeammateSets,
  mainPicks,
  setPicks,
  setTeammate,
  substatPicks,
  type ArtifactGuide,
  type GuideBuild,
  type Teammate,
} from "./artifact-guides.ts";
import {
  isSameSet,
  mainStatPicks,
  recommendedSets,
  setStandingNote,
  substatOptions,
  type RecommendedSet,
} from "../characters/character-builds.ts";
import { mainPickName } from "../characters/character-builds-panel.ts";
import { isReaction } from "../characters/reactions.ts";
import { SET_NEEDS } from "../characters/set-needs.ts";

const guides = await loadArtifactGuides();
await Promise.all([ensureBaseStatData(), ensureEquipmentData()]);
const guide = (key: string) => guides.get(key)!;
const character = (key: string) =>
  ({
    name_id: key,
    name: key,
    isOwned: true,
    progress: {
      level: 90,
      ascension: 6,
      constellation: 0,
      talents: { normal: 10, skill: 10, burst: 10 },
      weapon: null,
    },
  }) as CharacterOwned;
function pieces(
  location: string,
  setKey: string,
  mains: string[],
  substats: InventorySubstat[] = [],
): InventoryArtifact[] {
  return INVENTORY_ARTIFACT_SLOTS.map((slotKey, i) => ({
    location,
    setKey,
    slotKey,
    mainStatKey: ["hp", "atk", ...mains][i]!,
    level: 20,
    rarity: 5,
    lock: false,
    substats,
  }));
}
function summary(
  key: string,
  set: string,
  mains: string[],
  subs: string[],
): CharacterIndex {
  const pick = (key: string) => [{ key, teams: 5 }];
  return {
    key,
    weapons: [],
    sets: [{ key: set, count: 4, teams: 5 }],
    main_stats: {
      sands: pick(mains[0]!),
      goblet: pick(mains[1]!),
      circlet: pick(mains[2]!),
    },
    high_substat_rolls_liquid: {
      teams: 5,
      ranked: subs.map((key) => ({ key, mean: 2 })),
    },
    artifact_importance: { tier: "high", mean_pct_gain: 10 },
  } as unknown as CharacterIndex;
}
const single = (build: GuideBuild) => ({ sources: [], builds: [build] });
const isElement = (name: string) =>
  Object.hasOwn(stats[5][20], name.toLowerCase() + "_dmg_");
function knownNeeds(needs: Teammate): boolean {
  if ("element" in needs) return isElement(needs.element);
  if ("reaction" in needs) return isReaction(needs.reaction);
  return Object.hasOwn(bases, needs.character);
}
const rank = (grade?: string) =>
  ["poor", "fair", "good", "great"].indexOf(grade ?? "");
it("validates all 36 builds against character, set and stat data", () => {
  const known = new Set(sets.map((s) => toGoodKey(s.name)));
  assert.equal(guides.size, 32);
  assert.equal([...guides.values()].flatMap((g) => g.builds).length, 36);
  for (const [key, g] of guides) {
    assert.ok(Object.hasOwn(bases, key), key);
    for (const b of g.builds) {
      const check = (s: string | { halves: string[][] } | { key: string }) => {
        for (const k of typeof s === "string"
          ? [s]
          : "key" in s
            ? [s.key]
            : s.halves.flat())
          assert.ok(known.has(k), k);
      };
      for (const s of b.sets) {
        check(s);
        if (s.needs)
          assert.ok(knownNeeds(s.needs), `${key} ${JSON.stringify(s.needs)}`);
      }
      // The tile offers better sets, so there has to be one.
      const usable = b.sets.map((s) => !!s.fallback);
      assert.equal(usable[0], false, key);
      assert.deepEqual(usable, [...usable].sort(), key);
      const keys = [
        ...b.sands,
        ...b.goblet,
        ...b.circlet,
        ...b.must,
        ...b.nice,
        ...(b.on_favonius?.circlet ?? []),
        ...(b.on_favonius?.must ?? []),
      ];
      for (const rule of b.avoid) {
        if (rule.part === "sets") rule.keys.forEach(check);
        else keys.push(...rule.keys);
      }
      for (const k of keys) assert.ok(Object.hasOwn(stats[5][20], k), k);
      for (const k of [...b.must, ...b.nice])
        assert.ok(Object.hasOwn(AVG_ROLL, k), k);
    }
  }
});

const emblem = "EmblemOfSeveredFate";
const yelan = ["hp_", "hydro_dmg_", "critDMG_"];
it("uses the same ER as the roster and companion for every two-piece bonus", () => {
  const builds = summary("Yelan", emblem, yelan, []);
  for (const set of sets.filter((s) =>
    s.bonuses[0]?.description.startsWith("Energy Recharge +20%"),
  )) {
    const k = toGoodKey(set.name)!;
    const pair = pieces("Yelan", emblem, yelan).map((p, i) =>
      i < 2 ? { ...p, setKey: k } : p,
    );
    const view = rosterBuildViewFromOwned(character("Yelan"), [], pair);
    const sheet = computeRosterSheetStats({
      characterKey: "Yelan",
      pieces: pair,
    })!;
    const audit = auditArtifacts({ view, builds, guide: guide("Yelan") })!;
    assert.equal(audit.er?.have, k === emblem ? 120 : 140, k);
    assert.equal(audit.er?.have, Math.round(sheet.enerRech * 100));
  }
});

it("Yelan over 200% ER keeps her passing sim grade", () => {
  const builds = summary("Yelan", emblem, yelan, ["enerRech_", "critRate_"]);
  const view = rosterBuildViewFromOwned(
    character("Yelan"),
    [],
    pieces("Yelan", emblem, yelan, [
      { key: "enerRech_", value: 22 },
      { key: "critRate_", value: 13.2 },
    ]),
  );
  const audit = auditArtifacts({ view, builds, guide: guide("Yelan") })!;
  assert.equal(audit.er?.have, 230);
  assert.equal(audit.rolls?.grade, "great");
  assert.equal(audit.needsAttention, false);
});

it("caps only the extra ER credit the guide adds", () => {
  const builds = summary("Yelan", emblem, yelan, []);
  const view = rosterBuildViewFromOwned(
    character("Yelan"),
    [],
    pieces("Yelan", emblem, yelan, [{ key: "enerRech_", value: 22 }]),
  );
  const result = auditArtifacts({ view, builds, guide: guide("Yelan") })!;
  assert.ok(Math.abs(result.rolls!.rolls - 80 / 5.5) < 1e-6);
});

it("shield Zhongli excludes every damage pick, including reversed pairs and flat ATK", () => {
  const mains = ["atk_", "geo_dmg_", "critDMG_"];
  const builds = summary("Zhongli", emblem, mains, [
    "atk_",
    "critRate_",
    "critDMG_",
  ]);
  for (const set of [emblem, "NoblesseOblige", "ArchaicPetra"]) {
    const gear = pieces(
      "Zhongli",
      set,
      mains,
      ["atk", "atk_", "critRate_", "critDMG_"].map((key) => ({
        key,
        value: 10,
      })),
    );
    if (set === "ArchaicPetra")
      for (const p of gear.slice(0, 2)) p.setKey = "NoblesseOblige";
    const view = rosterBuildViewFromOwned(character("Zhongli"), [], gear);
    const audit = auditArtifacts({ view, builds, guide: guide("Zhongli") })!;
    assert.equal(audit.set.ok, false);
    const goals = gearGoals(builds, audit);
    const approved = goals.find((g) => g.kind === "set")!;
    assert.deepEqual(approved.equipped, []);
    assert.ok(
      !approved.approved.some((s) => s.kind === "single" && s.key === emblem),
    );
    for (const goal of goals)
      if (goal.kind === "main") assert.deepEqual(goal.wanted, ["hp_"]);
    assert.equal(audit.mains.length, 3);
    assert.equal(audit.rolls?.rolls, 0);
  }
});

it("removes only the banned pairing from the approved set list", () => {
  const builds = summary("Zhongli", emblem, ["hp_", "hp_", "hp_"], []);
  builds.set_pairs = [
    { sets: [["NoblesseOblige", "GoldenTroupe"], ["ArchaicPetra"]], teams: 1 },
  ];
  const gear = pieces("Zhongli", "ArchaicPetra", ["hp_", "hp_", "hp_"]);
  for (const p of gear.slice(0, 2)) p.setKey = "GoldenTroupe";
  const view = rosterBuildViewFromOwned(character("Zhongli"), [], gear);
  const audit = auditArtifacts({ view, builds, guide: guide("Zhongli") })!;
  const goal = gearGoals(builds, audit).find((g) => g.kind === "set")!;
  assert.deepEqual(goal.equipped, ["GoldenTroupe", "ArchaicPetra"]);
  for (const set of goal.approved)
    if (set.kind === "pair")
      assert.ok(!set.halves.flat().includes("NoblesseOblige"));
});

it("each build keeps exactly the allowed sim picks and never scores below the sim after exclusions", () => {
  const r = prng(4061);
  for (let i = 0; i < 400; i++) {
    const pct = ["hp_", "atk_", "def_"][r.int(3)]!;
    const flat = pct.slice(0, -1);
    const fav = !!r.int(2),
      ban = !!r.int(2),
      fromMain = !!r.int(2);
    const mains = [fromMain ? pct : "eleMas", "hydro_dmg_", "critRate_"];
    const keys = [
      "critRate_",
      "critDMG_",
      "enerRech_",
      ...(fromMain ? [] : [pct]),
    ];
    const builds = summary("Yelan", emblem, mains, keys);
    const subs = [pct, flat, ...keys.filter((k) => k !== pct)].map((key) => ({
      key,
      value: r.int(6) * AVG_ROLL[key]!,
    }));
    const view = rosterBuildViewFromOwned(
      character("Yelan"),
      [],
      pieces("Yelan", emblem, mains, subs),
    );
    if (fav)
      view.weapon = {
        key: "FavoniusWarbow",
        level: 90,
        ascension: 6,
        refinement: 1,
      };
    const source = { why: "test", source: "test" };
    const b: GuideBuild = {
      ...guide("Yelan").builds[0]!,
      avoid: ban
        ? [
            { ...source, part: fromMain ? "sands" : "substats", keys: [pct] },
            { ...source, part: "substats", keys: ["critRate_", "critDMG_"] },
            { ...source, part: "circlet", keys: ["critRate_", "critDMG_"] },
            { ...source, part: "sets", keys: [emblem] },
          ]
        : [],
    };
    const sim = auditArtifacts({ view, builds })!;
    const allowed = Object.keys(sim.rolls!.weights).filter(
      (k) =>
        !ban ||
        ![pct, flat, "critDMG_", ...(fav ? [] : ["critRate_"])].includes(k),
    );
    const reference =
      view.piecesBySlot
        .flower!.substats.filter((s) => allowed.includes(s.key))
        .reduce((n, s) => n + s.value / AVG_ROLL[s.key]!, 0) * 5;
    const baseline = auditArtifacts({
      view,
      builds,
      guide: single({ ...b, must: [], nice: [], er: null }),
    })!;
    assert.ok(Math.abs(baseline.rolls!.rolls - reference) < 1e-6);
    for (const er of [
      null,
      { note_below: 180, count_until: 100 + r.int(180) },
    ]) {
      const audit = auditArtifacts({
        view,
        builds,
        guide: single({ ...b, er }),
      })!;
      assert.equal(audit.set.ok, !ban);
      assert.equal(
        audit.mains.some((m) => m.slot === "sands"),
        ban && fromMain,
      );
      assert.equal(
        audit.mains.some((m) => m.slot === "circlet"),
        ban && !fav,
      );
      for (const key of Object.keys(sim.rolls!.weights))
        assert.equal(!!audit.rolls!.weights[key], allowed.includes(key));
      assert.ok(rank(audit.rolls?.grade) >= rank(baseline.rolls?.grade));
      assert.ok(!audit.needsAttention || baseline.needsAttention);
      if (!ban) assert.ok(!audit.needsAttention || sim.needsAttention);
    }
    assert.deepEqual(auditArtifacts({ view, builds }), sim);
  }
});

it("labels and ER notes leave counts, row order and action chips alone, even with another issue", () => {
  const r = prng(96);
  const roster = ["Yelan", "Furina", "Lauma", "Bennett"].map(character);
  const summaryFor = (key: string) => summary(key, emblem, yelan, []);
  const hunter = "MarechausseeHunter";
  const b = guide("Yelan").builds[0]!;
  for (let i = 0; i < 60; i++) {
    const artifacts = roster.flatMap((c) =>
      pieces(c.name_id, hunter, yelan, [
        { key: "critRate_", value: r.int(12) * 3.3 },
      ]),
    );
    const run = (notes: boolean, off = false) => {
      const build = {
        ...b,
        sets: [
          {
            key: hunter,
            count: 4,
            needs: notes ? { character: "Furina" } : undefined,
          },
        ],
        er: { note_below: notes ? 190 : null, count_until: 200 },
      };
      const rows = gradeAuditRoster({
        roster,
        artifacts,
        artifactChecks: !off,
        weapons: [],
        summaryFor,
        summaryError: false,
        resolvers: {},
        guides: new Map(roster.map((c) => [c.name_id, single(build)])),
      });
      if (off) return rows;
      for (const row of rows) {
        assert.equal(row.artifacts?.set.ok, true);
        assert.equal(row.artifacts?.er?.ok, notes ? false : undefined);
        assert.deepEqual(
          row.artifacts?.set.needs,
          notes ? { character: "Furina" } : undefined,
        );
      }
      const next = buildNextRows(rows, new Map()),
        done = onTrackRows(rows);
      return [
        auditFilterCounts(next, done, 0),
        next.map((x) => x.nameId),
        done.map((x) => x.nameId),
        rows.map((x) => [
          x.artifacts?.needsAttention,
          artifactChips(x.artifacts),
        ]),
      ];
    };
    assert.deepEqual(run(true), run(false));
    assert.deepEqual(
      run(true, true),
      gradeAuditRoster({
        roster,
        weapons: [],
        artifacts: [],
        artifactChecks: false,
        summaryFor,
        summaryError: false,
        resolvers: {},
      }),
    );
  }
});

it("accepts each guide's first set and mains against a different sim, with no cross-build exclusions", () => {
  for (const [key, g] of guides) {
    const builds = summary(
      key,
      "GladiatorsFinale",
      ["def_", "geo_dmg_", "heal_"],
      [],
    );
    for (const b of g.builds) {
      const set = b.sets[0]!;
      assert.ok("key" in set);
      const view = rosterBuildViewFromOwned(
        character(key),
        [],
        pieces(key, set.key, [b.sands[0]!, b.goblet[0]!, b.circlet[0]!]),
      );
      assert.equal(auditArtifacts({ view, builds })!.set.ok, false);
      const audit = auditArtifacts({ view, builds, guide: g })!;
      assert.ok(audit.set.ok, key);
      const goal = gearGoals(builds, audit).find((g) => g.kind === "set")!;
      assert.deepEqual(goal.equipped, [set.key]);
      assert.deepEqual(audit.mains, [], key);
    }
  }
});

it("regrades only checked characters with the loaded guides when someone is ignored", async (t) => {
  const roster = [character("Zhongli"), character("Yelan")];
  const artifacts = roster.flatMap((c) =>
    pieces(c.name_id, emblem, yelan, [
      { key: "enerRech_", value: 22 },
      { key: "critRate_", value: 13.2 },
    ]),
  );
  const characters = Object.fromEntries(
    roster.map((c) => [
      c.name_id,
      summary(c.name_id, emblem, yelan, ["enerRech_", "critRate_"]),
    ]),
  );
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ weapons: [], artifacts, characters }),
  );
  const grade = await loadAuditGrades({ artifactChecks: true });
  const all = grade(roster);
  assert.equal(all[0]?.artifacts?.buildName, guide("Zhongli").builds[0]!.name);
  assert.equal(all[0]?.artifacts?.needsAttention, true);
  const { checked, ignored } = splitIgnored(roster, new Set(["Zhongli"]));
  const rows = grade(checked);
  assert.equal(rows[0]?.artifacts?.buildName, guide("Yelan").builds[0]!.name);
  assert.deepEqual(
    auditFilterCounts(
      buildNextRows(rows, new Map()),
      onTrackRows(rows),
      ignored.length,
    ),
    { next: 0, levels: 0, artifacts: 0, done: 1, ignored: 1 },
  );
});

/** The guide without its notes: no ER target and no teammate labels. */
const withoutNotes = (g: ArtifactGuide): ArtifactGuide => ({
  ...g,
  builds: g.builds.map((b) => ({
    ...b,
    sets: b.sets.map(({ needs: _, ...set }) => set as typeof set & object),
    er: b.er && { ...b.er, note_below: null },
  })),
});

it("only a problem that puts someone on the list looks like one, and notes change nothing", () => {
  const r = prng(4110);
  const pick = <T>(from: readonly T[]) => from[r.int(from.length)]!;
  const keys = [...guides.keys()];
  const roster = keys.map(character);
  const setKeys = [
    ...new Set(
      [...guides.values()].flatMap((g) =>
        g.builds.flatMap((b) =>
          b.sets.flatMap((s) => ("key" in s ? s.key : [])),
        ),
      ),
    ),
    "GladiatorsFinale",
  ];
  const mainKeys = {
    sands: ["hp_", "atk_", "def_", "eleMas", "enerRech_"],
    goblet: ["hp_", "atk_", "eleMas", "hydro_dmg_", "electro_dmg_"],
    circlet: ["critRate_", "critDMG_", "hp_", "eleMas", "heal_"],
  };
  const randomMains = () => [
    pick(mainKeys.sands),
    pick(mainKeys.goblet),
    pick(mainKeys.circlet),
  ];
  const seen = { er: 0, mild: 0, label: 0, failed: 0, crit: 0, modest: 0 };

  for (let i = 0; i < 80; i++) {
    const summaries = new Map(
      keys.map((key) => {
        const base = summary(key, pick(setKeys), randomMains(), [
          "critRate_",
          "enerRech_",
        ]);
        const favonius = {
          weapon: { key: "FavoniusLance" },
          main_stats: { circlet: "critRate_" },
          substat_rolls: { critRate_: 8, enerRech_: 8 },
        };
        return [
          key,
          {
            ...base,
            stat_recommendations: {
              mode: r.int(2) ? "checklist" : "rolls",
              teams: 5,
              burst_teams: 5,
              fav_teams: 5,
              enerRech_if_burst: true,
              critRate_if_fav: true,
              delta_stats: [],
            },
            build_examples: [favonius],
          } as unknown as CharacterIndex,
        ];
      }),
    );
    const artifacts = roster.flatMap((c) =>
      pieces(c.name_id, pick(setKeys), randomMains(), [
        { key: "critRate_", value: r.int(5) * 3.3 },
        { key: "enerRech_", value: r.int(5) * 5.5 },
      ]),
    );
    const weapons = roster
      .filter(() => r.int(2))
      .map((c) => ({
        key: "FavoniusLance",
        level: 90,
        ascension: 6,
        refinement: 1,
        location: c.name_id,
        lock: false,
      }));
    const grade = (use?: ReadonlyMap<string, ArtifactGuide>) =>
      gradeAuditRoster({
        roster,
        guides: use,
        weapons,
        artifacts,
        summaryFor: (key) => summaries.get(key)!,
        summaryError: false,
        resolvers: {},
      });

    const guided = grade(guides);
    for (const row of [...guided, ...grade()]) {
      // Too little CRIT Rate for a Favonius weapon always lists its holder.
      const lowCrit = row.artifacts?.crit?.ok === false;
      if (lowCrit) {
        assert.equal(row.artifacts!.needsAttention, true, row.nameId);
        seen.crit++;
        if (row.artifacts!.mainsMild) seen.modest++;
      }
      assert.equal(
        artifactChips(row.artifacts).some(
          (chip) => chip.title === "CRIT Rate on Favonius",
        ),
        lowCrit,
      );
      for (const goal of gearGoals(row.builds!, row.artifacts)) {
        if (goal.mild) assert.equal(goal.reached, false);
        if (goal.label === "ER" && goal.reached === false) {
          assert.equal(goal.mild, true);
          seen.er++;
        }
        if (goal.kind === "set" && goal.needs) {
          assert.equal(goal.reached, true);
          seen.label++;
        }
        if (goal.kind === "main" && goal.mild) seen.mild++;
        if (goal.label === "CRIT") assert.equal(goal.mild, undefined);
        if (goal.reached === false && !goal.mild) {
          assert.equal(row.artifacts!.needsAttention, true, goal.label);
          seen.failed++;
        }
      }
    }

    const lists = (rows: typeof guided) => {
      const next = buildNextRows(rows, new Map());
      const done = onTrackRows(rows);
      return [
        auditFilterCounts(next, done, 0),
        next.map((x) => x.nameId),
        done.map((x) => x.nameId),
        rows.map((x) => x.artifacts?.needsAttention),
      ];
    };
    const plain = new Map([...guides].map(([k, g]) => [k, withoutNotes(g)]));
    assert.deepEqual(lists(guided), lists(grade(plain)));
  }
  for (const [what, n] of Object.entries(seen)) assert.ok(n > 0, what);
});

it("teammate labels on Builds never add, drop or reorder a set", () => {
  const r = prng(4111);
  const setKeys = ["MarechausseeHunter", "DeepwoodMemories", emblem];
  let labelled = 0;
  for (let i = 0; i < 500; i++) {
    const needs = () =>
      [undefined, { character: "Furina" }, { element: "Dendro" }][r.int(3)];
    const random: ArtifactGuide = {
      sources: [],
      builds: Array.from({ length: 1 + r.int(2) }, () => ({
        ...guide("Yelan").builds[0]!,
        sets: setKeys
          .filter(() => r.int(2))
          .map((key) => ({ key, count: 4, needs: needs() })),
      })),
    };
    const sets: RecommendedSet[] = setKeys.map((key) => ({
      kind: "single",
      key,
      count: r.int(4) ? 4 : 2,
      ...(r.int(4) ? {} : { needsElement: "Pyro" }),
    }));
    const out = labelTeammateSets(sets, random);
    assert.equal(out.length, sets.length);
    out.forEach((set, at) => {
      const from = sets[at]!;
      assert.ok(set.kind === "single" && from.kind === "single");
      assert.deepEqual([set.key, set.count], [from.key, from.count]);
      if (from.needsElement) return assert.equal(set, from);
      const picks = random.builds
        .flatMap((b) => b.sets)
        .filter((s) => "key" in s && s.key === set.key && set.count === 4);
      const free = picks.length === 0 || picks.some((s) => !s.needs);
      assert.deepEqual(setTeammate(set), free ? undefined : picks[0]!.needs);
      if (!free) labelled++;
    });
    assert.deepEqual(labelTeammateSets(sets, undefined), sets);
  }
  assert.ok(labelled > 0);
});

it("hand-kept set labels name real characters, sets and needs, and no set a guide picks", () => {
  const known = new Set(sets.map((s) => toGoodKey(s.name)));
  for (const [key, labels] of Object.entries(SET_NEEDS)) {
    assert.ok(Object.hasOwn(bases, key), key);
    const picks = guides.get(key)?.builds.flatMap((b) => b.sets) ?? [];
    for (const [set, label] of Object.entries(labels)) {
      assert.ok(known.has(set), set);
      // The guide labels what it picks, so an entry would be a second source.
      assert.ok(
        !picks.some((p) => "key" in p && p.key === set),
        `${key} ${set}`,
      );
      assert.ok(knownNeeds(setTeammate(label)!), `${key} ${set}`);
    }
  }
});

it("labels change nothing but the label: same sets, same order, for any sims", () => {
  const r = prng(7302);
  const all = sets.map((s) => toGoodKey(s.name)!);
  const seen = { labelled: 0, kept: 0 };
  const plain = (list: readonly RecommendedSet[]) =>
    list.map(
      ({ needsElement: _e, needsReaction: _r, needsCharacter: _c, ...set }) =>
        set,
    );
  const keys = [...Object.keys(SET_NEEDS), ...guides.keys(), "Amber"];
  for (let i = 0; i < 1500; i++) {
    const key = keys[r.int(keys.length)]!;
    const own = [
      ...Object.keys(SET_NEEDS[key] ?? {}),
      ...(guides
        .get(key)
        ?.builds.flatMap((b) =>
          b.sets.flatMap((s) => ("key" in s ? s.key : [])),
        ) ?? []),
    ];
    const pool = [...new Set([...own, ...all.slice(r.int(20), 30)])];
    const set_ranking = pool
      .filter(() => r.int(2))
      .map((set) => ({
        key: set,
        count: r.int(4) ? 4 : 2,
        pct_vs_best: [-r.int(8)],
        ...(r.int(4) ? {} : { needs_element: "Dendro" }),
      }));
    const builds = { key, sets: [], set_ranking } as unknown as CharacterIndex;
    const bare = recommendedSets({ ...builds, key: "nobody" });
    const listed = labelTeammateSets(recommendedSets(builds), guides.get(key));
    assert.deepEqual(plain(listed), plain(bare));
    for (const [n, set] of listed.entries()) {
      if (set.kind !== "single") continue;
      // What the sims say always wins, and two-piece bonuses need no reaction.
      if (bare[n]!.needsElement) {
        assert.equal(set.needsElement, "Dendro");
        assert.equal(set.needsReaction, undefined);
        seen.kept++;
      }
      if (set.count !== 4 && !bare[n]!.needsElement)
        assert.equal(setTeammate(set), undefined);
      if (set.needsReaction) seen.labelled++;
    }
  }
  assert.ok(seen.labelled > 50 && seen.kept > 50, JSON.stringify(seen));
});

it("Builds adds each guide set once, after the sims, with usable ones last", () => {
  const r = prng(5150);
  const names = [emblem, "NoblesseOblige", "GildedDreams", "ArchaicPetra"];
  const some = () => names.filter(() => r.int(2));
  const half = () => {
    const keys = some();
    return keys.length ? keys : [names[r.int(names.length)]!];
  };
  const pair = () => ({ halves: [half(), half()] as [string[], string[]] });
  const inside = (narrow: RecommendedSet, wide: RecommendedSet) => {
    if (narrow.kind !== "pair" || wide.kind !== "pair") return false;
    const [[a, b], [c, d]] = [narrow.halves, wide.halves];
    const has = (x: string[], y: string[]) => x.every((k) => y.includes(k));
    return (has(a, c) && has(b, d)) || (has(a, d) && has(b, c));
  };
  const seen = {
    added: 0,
    usable: 0,
    widened: 0,
    upgraded: 0,
    behind: 0,
    geo: 0,
  };
  // A median of one team, in half percents. Below -8.5 rounds to -9.
  const pct = () => [-r.int(60) / 2];
  for (let i = 0; i < 8000; i++) {
    const simmed = r.int(3) > 0;
    const ranked = [
      ...some().map((key) => ({ key, count: 4, pct_vs_best: pct() })),
      ...(r.int(2) ? [{ ...pair(), pct_vs_best: r.int(3) ? [0] : pct() }] : []),
    ];
    // Losses are against the best set, so one of them has none.
    const top = Math.max(...ranked.map((row) => row.pct_vs_best[0]!));
    for (const row of ranked) row.pct_vs_best[0]! -= top;
    const builds = {
      key: "nobody",
      weapons: [],
      sets: simmed ? [{ key: emblem, count: 4, teams: 1 }] : [],
      ...(simmed ? { set_ranking: ranked } : {}),
      game_build: {
        sets: some().map((key) => ({ key, count: 4 })),
        main_stats: {},
        substats: [],
      },
    } as unknown as CharacterIndex;
    const random: ArtifactGuide = {
      sources: [],
      builds: Array.from({ length: 1 + r.int(2) }, () => ({
        ...guide("Yelan").builds[0]!,
        sets: [
          ...some().map((key) => ({
            key,
            count: 4,
            ...(r.int(2) ? {} : { needs: { element: "Geo" } }),
          })),
          ...(r.int(2) ? [pair()] : []),
        ].map((set) => (r.int(3) ? set : { ...set, fallback: true as const })),
      })),
    };
    const listed = recommendedSets(builds);
    const picks = setPicks(builds, random);
    const at = JSON.stringify({ listed, random: random.builds, picks });
    const wanted = random.builds
      .flatMap((b) => b.sets)
      .map((s) => ({
        ...s,
        kind: "key" in s ? "single" : "pair",
      })) as RecommendedSet[];
    const good = wanted.filter((s) => !s.fallback);
    // The guide only takes the sims' best set with a Geo teammate.
    const won = ranked.find((row) => row.pct_vs_best[0] === 0);
    const wonPicks = random.builds
      .flatMap((b) => b.sets)
      .filter((s) => won && "key" in won && "key" in s && s.key === won.key);
    const geoOnly = wonPicks.length > 0 && wonPicks.every((s) => s.needs);

    picks.forEach((s, n) => {
      assert.equal(
        picks.findIndex((o) => isSameSet(o, s)),
        n,
        at,
      );
      // Usable only when nothing recommends it outright.
      const kept = listed.some(
        (o) =>
          isSameSet(o, s) ||
          (inside(o, s) && good.some((g) => isSameSet(g, s))),
      );
      const measured = ranked.find((row) =>
        isSameSet(
          { ...row, kind: "key" in row ? "single" : "pair" } as RecommendedSet,
          s,
        ),
      );
      // Well behind in our sims, and not for lack of a teammate.
      const far =
        simmed &&
        !!measured &&
        measured.pct_vs_best[0]! < -8.5 &&
        !setTeammate(s);
      const behind = far && !geoOnly;
      if (far && geoOnly && !kept && good.some((o) => isSameSet(o, s)))
        seen.geo++;
      const outright = good.some((o) => isSameSet(o, s)) && !behind;
      assert.equal(!!s.fallback, !kept && !outright, at);
      if (behind && !kept && good.some((o) => isSameSet(o, s))) seen.behind++;
      if (s.fallback) seen.usable++;
      else if (wanted.some((o) => o.fallback && isSameSet(o, s)))
        seen.upgraded++;
    });
    const flags = picks.map((s) => !!s.fallback);
    assert.deepEqual(flags, [...flags].sort(), at);
    for (const s of wanted)
      assert.ok(
        picks.some((o) => isSameSet(o, s)),
        at,
      );
    // Every listed set is still there, or inside a wider pair from the guide.
    const homes = listed.map((s) => {
      const wide = good.find((o) => inside(s, o)) ?? s;
      if (!isSameSet(wide, s)) seen.widened++;
      return picks.findIndex((o) => isSameSet(o, wide));
    });
    assert.ok(!homes.includes(-1), at);
    if (simmed) {
      // In the order they had, before anything the guide adds.
      const order = [...new Set(homes)];
      assert.deepEqual(order, [...order.keys()], at);
      if (picks.length > order.length) seen.added++;
    } else if (good.length > 0) assert.ok(isSameSet(picks[0]!, good[0]!), at);
    assert.deepEqual(setPicks(builds, undefined), listed, at);
  }
  for (const [what, n] of Object.entries(seen)) assert.ok(n > 50, what);
});

it("Builds hides sim stats the guide excludes, then adds the guide's own", () => {
  const r = prng(6120);
  const slots = ["sands", "goblet", "circlet"] as const;
  const labels = { sands: "Sands", goblet: "Goblet", circlet: "Circlet" };
  const seen = {
    filled: 0,
    addedToSims: 0,
    addedToGame: 0,
    hidden: 0,
    spared: 0,
    favonius: 0,
    subsFilled: 0,
    subsAdded: 0,
    subsDropped: 0,
    subsTagged: 0,
    subsExcluded: 0,
    subsFavonius: 0,
    subsFavoniusAdded: 0,
  };
  const keys = [...guides.keys()];
  for (let i = 0; i < 20000; i++) {
    const key = keys[r.int(keys.length)]!;
    const g = guide(key);
    const first = g.builds[0]!;
    const some = (list: string[]) => list.filter(() => r.int(5) === 0);
    const listing = () => ({
      sands: some(["atk_", "enerRech_", "eleMas"]),
      goblet: some(["atk_", "geo_dmg_", "cryo_dmg_"]),
      circlet: some(["critRate_", "critDMG_", "heal_"]),
    });
    const sim = listing();
    const weapon = r.int(2) ? "FavoniusLance" : "StaffOfHoma";
    const builds = {
      key,
      weapons: [],
      sets: [],
      main_stats: Object.fromEntries(
        slots.map((s) => [s, sim[s].map((k) => ({ key: k, teams: 1 }))]),
      ),
      build_examples: sim.circlet.includes("critRate_")
        ? [{ weapon: { key: weapon }, main_stats: { circlet: "critRate_" } }]
        : [],
      substat_rolls_liquid: {
        teams: 1,
        ranked: some(["critDMG_", "atk_"]).map((k) => ({ key: k, mean: 3 })),
      },
      ...(r.int(2)
        ? {
            game_build: {
              sets: [],
              main_stats: listing(),
              substats: some(["critRate_", "atk_"]),
            },
          }
        : {}),
    } as unknown as CharacterIndex;
    const shown = {} as Record<(typeof slots)[number], string[]>;
    const gone = {} as Record<(typeof slots)[number], string[]>;
    for (const slot of slots) {
      const at = `${key} ${slot} ${JSON.stringify(builds)}`;
      const listed = mainStatPicks(builds, slot);
      const picks = mainPicks(builds, g, slot);
      const onFav = (bs: typeof g.builds) =>
        slot === "circlet"
          ? bs.flatMap((b) => b.on_favonius?.circlet ?? [])
          : [];
      const worn =
        weapon === "FavoniusLance" && sim.circlet.includes("critRate_");
      const excluded = (k: string) =>
        first.avoid.some((a) => a.part === slot && a.keys.includes(k)) &&
        !g.builds.some((b) => b[slot].includes(k)) &&
        !(worn && onFav(g.builds).includes(k));
      const out = listed.filter((p) => !p.inGame && excluded(p.key));
      const kept = listed.filter((p) => !out.includes(p));
      // Only the main role's. With nothing listed, every build's.
      const from = listed.length > 0 ? [first] : g.builds;
      const wanted = [
        ...new Set([...from.flatMap((b) => b[slot]), ...onFav(from)]),
      ].filter((k) => !kept.some((p) => p.key === k));
      assert.ok(picks.length > 0, at);
      assert.deepEqual(
        picks.map((p) => [p.key, p.inGame, !!p.fromGuide]),
        [
          ...kept.map((p) => [p.key, p.inGame, false]),
          ...wanted.map((k) => [k, false, listed.length > 0]),
        ],
        at,
      );
      for (const pick of picks) {
        const simmed = kept.some((p) => p === pick || p.key === pick.key);
        const only =
          onFav(from).includes(pick.key) &&
          !from.some((b) => b[slot].includes(pick.key));
        // A sim that wears it with another weapon denies the label, unless
        // the guide overruled that sim.
        const denied =
          !worn &&
          sim.circlet.includes(pick.key) &&
          !out.some((p) => p.key === pick.key);
        assert.equal(!!pick.favonius, only && !denied, at);
        if (pick.favonius) seen.favonius++;
        if (simmed && first.avoid.some((a) => a.part === slot)) seen.spared++;
      }
      if (listed.length === 0) seen.filled++;
      else if (wanted.length)
        seen[listed.some((p) => !p.inGame) ? "addedToSims" : "addedToGame"]++;
      seen.hidden += out.length;
      assert.deepEqual(mainPicks(builds, undefined, slot), listed);
      shown[slot] = picks.map((p) => p.key);
      gone[slot] = out
        .map((p) => p.key)
        .filter((k) => !shown[slot].includes(k));
    }
    const listed = substatOptions(builds);
    const all = substatPicks(builds, g);
    const roles = listed.length > 0 ? [first] : g.builds;
    const wants = (b: GuideBuild, k: string) =>
      b.must.includes(k) || b.nice.includes(k);
    const excluded = (k: string) =>
      first.avoid.some((a) => a.part === "substats" && a.keys.includes(k)) &&
      !g.builds.some((b) => wants(b, k));
    const forFavonius = (k: string) =>
      roles.some((b) => b.on_favonius?.must.includes(k));
    // A sim that wears it with another weapon denies the label, unless the
    // guide excludes the stat anyway.
    const denied =
      weapon !== "FavoniusLance" && sim.circlet.includes("critRate_");
    for (const pick of all) {
      const only =
        forFavonius(pick.key) && !roles.some((b) => wants(b, pick.key));
      assert.equal(!!pick.favonius, only && (excluded(pick.key) || !denied));
      if (pick.favonius) seen.subsFavonius++;
    }
    assert.ok(all.length > 0);
    // Those for a Favonius weapon go last, so a must is always ahead.
    const plain = all.filter((p) => !p.favonius);
    const favs = all.filter((p) => p.favonius);
    assert.deepEqual(all, [...plain, ...favs]);
    const picks = [
      ...plain.filter((p) => !p.fromGuide),
      ...favs.filter((p) => !p.fromGuide),
      ...plain.filter((p) => p.fromGuide),
      ...favs.filter((p) => p.fromGuide),
    ];
    if (listed.length > 0) {
      // A substat listed only as a main stat we now hide goes with it.
      const slotsOf = (row: (typeof listed)[number]) =>
        slots
          .filter(
            (s) =>
              row.mainSlots.includes(labels[s]) && !gone[s].includes(row.key),
          )
          .map((s) => labels[s]);
      const allowed = listed.filter(
        (row) => !excluded(row.key) || forFavonius(row.key),
      );
      seen.subsExcluded += listed.length - allowed.length;
      const kept = allowed.filter(
        (row) => row.source !== "main" || slotsOf(row).length > 0,
      );
      const own = picks.filter((p) => !p.fromGuide);
      assert.deepEqual(
        own.map((p) => p.key).sort(),
        kept.map((p) => p.key).sort(),
      );
      for (const row of own) {
        const before = kept.find((k) => k.key === row.key)!;
        // The note names every slot whose main stats show it.
        assert.deepEqual(
          row.mainSlots,
          slots.filter((s) => shown[s].includes(row.key)).map((s) => labels[s]),
        );
        assert.equal(row.matchesMain, row.mainSlots.length > 0);
        assert.equal(row.mean, before.mean);
        if (row.mainSlots.length > before.mainSlots.length) seen.subsTagged++;
      }
      // The rest keep their order.
      assert.deepEqual(
        plain.filter((p) => !p.fromGuide).map((p) => p.key),
        kept.map((p) => p.key).filter((k) => !favs.some((p) => p.key === k)),
      );
      const added = picks.slice(own.length);
      // With no sims to say who wears Favonius, the guide's CRIT Rate joins.
      const gameOnly = listed.every((row) => row.source === "game");
      const fav = gameOnly ? (first.on_favonius?.must ?? []) : [];
      assert.deepEqual(
        added.map((p) => [p.key, p.fromGuide]),
        [...new Set([...first.must, ...fav])]
          .filter((k) => !kept.some((row) => row.key === k))
          .map((k) => [k, true]),
      );
      if (added.some((p) => p.favonius)) seen.subsFavoniusAdded++;
      seen.subsDropped += allowed.length - kept.length;
      seen.subsAdded += added.length;
      for (const pick of added)
        assert.equal(
          pick.matchesMain,
          slots.some((s) => shown[s].includes(pick.key)),
        );
    } else {
      const every = (part: "must" | "nice") => g.builds.flatMap((b) => b[part]);
      assert.deepEqual(
        all.map((p) => p.key),
        [
          ...new Set([
            ...every("must"),
            ...every("nice"),
            ...g.builds.flatMap((b) => b.on_favonius?.must ?? []),
          ]),
        ],
      );
      for (const pick of picks) {
        assert.equal(pick.fromGuide, undefined);
        assert.equal(
          pick.matchesMain,
          slots.some((s) => shown[s].includes(pick.key)),
        );
      }
      seen.subsFilled++;
    }
    assert.deepEqual(substatPicks(builds, undefined), listed);
  }
  for (const [what, n] of Object.entries(seen))
    assert.ok(n > 50, `${what} ${n}`);
});

it("Builds keeps an excluded sim stat where the guide names none of its own", () => {
  const builds = {
    key: "Zhongli",
    weapons: [],
    sets: [],
    main_stats: { sands: [{ key: "atk_", teams: 1 }], goblet: [], circlet: [] },
  } as unknown as CharacterIndex;
  const zhongli = guide("Zhongli");
  const names = (g: ArtifactGuide) =>
    mainPicks(builds, g, "sands").map(({ key }) => key);
  assert.deepEqual(names(zhongli), ["hp_"]);
  const silent = { ...zhongli.builds[0]!, sands: [] };
  assert.deepEqual(names({ ...zhongli, builds: [silent] }), ["atk_"]);
  // Another build that wants it keeps it.
  const other = { ...zhongli.builds[0]!, sands: ["atk_"], avoid: [] };
  const both = { ...zhongli, builds: [zhongli.builds[0]!, other] };
  assert.deepEqual(names(both), ["atk_", "hp_"]);
});

it("Builds hides excluded substats unless another build wants them", () => {
  const builds = {
    key: "Zhongli",
    weapons: [],
    sets: [],
    main_stats: { sands: [], goblet: [], circlet: [] },
    substat_rolls_liquid: {
      teams: 1,
      ranked: [{ key: "critDMG_", mean: 3 }],
    },
  } as unknown as CharacterIndex;
  const main = guide("Zhongli").builds[0]!;
  const names = (...list: GuideBuild[]) =>
    substatPicks(builds, { sources: [], builds: list }).map(({ key }) => key);
  assert.deepEqual(names(main), ["hp_"]);
  const other = { ...main, nice: ["critDMG_"], avoid: [] };
  assert.deepEqual(names(main, other), ["critDMG_", "hp_"]);
  // Without a must to show instead, the list would be empty.
  assert.deepEqual(names({ ...main, must: [] }), ["critDMG_"]);
});

it("Builds says when only a Favonius weapon wants a CRIT Rate circlet", () => {
  const sims = (key: string, ...weapons: string[]) =>
    ({
      key,
      weapons: [],
      sets: [],
      main_stats: {
        sands: [],
        goblet: [],
        circlet: [{ key: "critRate_", teams: 1 }],
      },
      build_examples: weapons.map((weapon) => ({
        weapon: { key: weapon },
        main_stats: { circlet: "critRate_" },
      })),
    }) as unknown as CharacterIndex;
  const names = (builds: CharacterIndex) =>
    mainPicks(builds, guide(builds.key), "circlet").map(mainPickName);
  const lance = "FavoniusLance";
  assert.deepEqual(names(sims("Iansan", lance)), [
    "CRIT Rate (Favonius)",
    "ATK%",
  ]);
  // One simmed team wears it for its own sake.
  assert.equal(names(sims("Iansan", lance, "StaffOfHoma"))[0], "CRIT Rate");
  // Only Mizuki's other build takes it with any weapon.
  const mizuki = sims("YumemizukiMizuki");
  mizuki.main_stats.circlet = [{ key: "eleMas", teams: 1 }];
  assert.deepEqual(names(mizuki), [
    "Elemental Mastery",
    "CRIT Rate (Favonius)",
  ]);
  // Old rows can have builds but no ranks: the build still counts.
  const old = sims("Iansan", "CalamityQueller");
  old.main_stats.circlet = [];
  assert.ok(!names(old).includes("CRIT Rate (Favonius)"));
  assert.ok(names(old).includes("CRIT Rate"));
  // Venti's guide takes it with any weapon.
  assert.equal(names(sims("Venti", "FavoniusWarbow"))[0], "CRIT Rate");
});

it("Builds moves guide sets our sims put well behind, and the audit doesn't", () => {
  const row = (key: string, ...pct_vs_best: number[]) => ({
    key,
    count: 4,
    teams: pct_vs_best.length,
    pct_vs_best,
  });
  const citlali = (...tenacity: number[]) => ({
    ...summary("Citlali", "ScrollOfTheHeroOfCinderCity", [], []),
    set_ranking: [
      row("ScrollOfTheHeroOfCinderCity", ...tenacity.map(() => 0)),
      row("TenacityOfTheMillelith", ...tenacity),
    ],
  });
  const find = (builds: CharacterIndex) =>
    setPicks(builds, guide("Citlali")).find(
      (s) => s.kind === "single" && s.key === "TenacityOfTheMillelith",
    )!;
  assert.equal(find(citlali(-8.63)).fallback, true);
  assert.equal(find(citlali(-8.4)).fallback, undefined);
  // As good as the best in one team.
  assert.equal(find(citlali(-1, -13, -13)).fallback, undefined);
  // The tooltip keeps the number.
  assert.match(setStandingNote(find(citlali(-12.6)))!, /^-12\.6% team DPS/);

  // Sara's guide only takes the winner, Petra, with a Geo teammate. The same
  // losses to a set any team can use do count.
  const usable = (best: string) =>
    setPicks(
      {
        ...summary("KujouSara", best, [], []),
        set_ranking: [
          row(best, 0),
          row(emblem, -10.08),
          row("NoblesseOblige", -8.63),
        ],
      },
      guide("KujouSara"),
    ).flatMap((s) => (s.kind === "single" && s.fallback ? s.key : []));
  assert.deepEqual(usable("ArchaicPetra"), []);
  assert.deepEqual(usable("TenacityOfTheMillelith"), [
    emblem,
    "NoblesseOblige",
  ]);

  const mains = ["hp_", "hp_", "hp_"];
  const audit = auditArtifacts({
    view: rosterBuildViewFromOwned(
      character("Citlali"),
      [],
      pieces("Citlali", "TenacityOfTheMillelith", mains),
    ),
    builds: citlali(-12.6),
    guide: guide("Citlali"),
  })!;
  assert.deepEqual([audit.set.ok, audit.set.fallback], [true, undefined]);
});

it("a less recommended set passes as usable, with only better sets to pick", () => {
  let checked = 0;
  let recommended = 0;
  for (const [key, g] of guides) {
    for (const b of g.builds) {
      for (const set of b.sets) {
        if (!("key" in set) || !set.fallback) continue;
        const mains = [b.sands[0]!, b.goblet[0]!, b.circlet[0]!];
        // With other sims, and with none.
        // No artifact importance, so only the set and mains can flag anyone.
        for (const sims of [
          summary(
            key,
            b.sets.flatMap((s) => ("key" in s ? s.key : []))[0]!,
            mains,
            [],
          ),
          {
            ...summary(key, "", mains, []),
            sets: [],
            main_stats: { sands: [], goblet: [], circlet: [] },
          },
        ]) {
          const builds = { ...sims, artifact_importance: undefined };
          // Another build may recommend it outright, if it takes these mains.
          const usable: boolean = !g.builds.some(
            (o): boolean =>
              o.sets.some(
                (s): boolean => "key" in s && s.key === set.key && !s.fallback,
              ) &&
              (sims.sets.length > 0 ||
                (o.sands.includes(mains[0]!) &&
                  o.goblet.includes(mains[1]!) &&
                  o.circlet.includes(mains[2]!))),
          );
          const grade = (setKey: string) => {
            const view = rosterBuildViewFromOwned(
              character(key),
              [],
              pieces(key, setKey, mains),
            );
            const audit = auditArtifacts({ view, builds, guide: g })!;
            const goal = gearGoals(builds, audit).find(
              (x) => x.kind === "set",
            )!;
            return { audit, goal };
          };
          const { audit, goal } = grade(set.key);
          assert.equal(audit.set.ok, true, key);
          assert.equal(audit.needsAttention, false, key);
          const want: (boolean | undefined)[] = usable
            ? [false, true]
            : [true, undefined];
          if (!usable) recommended++;
          assert.deepEqual([goal.reached, goal.mild], want, key);
          assert.deepEqual(goal.equipped, [set.key]);
          assert.ok(!artifactChips(audit).some((c) => c.tone === "strong"));
          if (!usable) continue;
          const better = goal.approved.findIndex((s) => s.fallback);
          assert.ok(better > 0, key);
          assert.ok(goal.approved.slice(better).every((s) => s.fallback));
          const best = grade((b.sets[0] as { key: string }).key).goal;
          assert.deepEqual([best.reached, best.mild], [true, undefined], key);
          checked++;
        }
      }
    }
  }
  assert.deepEqual([checked, recommended], [21, 1]);
});

it("shows the reaction label in the audit when the set is worn", () => {
  for (const [key, set, needs] of [
    ["YaeMiko", "HeartOfTheFurnace", { reaction: "stellarConduct" }],
    ["YaeMiko", "DisenchantmentInDeepShadow", { element: "Cryo" }],
    ["Lohen", "DisenchantmentInDeepShadow", { element: "Electro" }],
    ["Faruzan", "HeartOfTheFurnace", { reaction: "stellarSwirl" }],
    ["Yelan", "SilkenMoonsSerenade", { reaction: "lunar" }],
    ["Bennett", "ArchaicPetra", { element: "Geo" }],
  ] as const) {
    const builds = summary(key, set, yelan, []);
    const view = rosterBuildViewFromOwned(
      character(key),
      [],
      pieces(key, set, yelan),
    );
    const audit = auditArtifacts({ view, builds, guide: guides.get(key) });
    const goal = gearGoals(builds, audit).find((g) => g.kind === "set")!;
    assert.deepEqual(goal.needs, needs, key);
  }
});
