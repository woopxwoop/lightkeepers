import assert from "node:assert/strict";
import { it } from "node:test";
import { gearGoals } from "./gear-goals.ts";
import { prng } from "../testing/prng.ts";
import {
  ensureBaseStatData,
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
import type { GuideBuild } from "./artifact-guides.ts";

const guides = await loadArtifactGuides();
await ensureBaseStatData();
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
const rank = (grade?: string) =>
  ["poor", "fair", "good", "great"].indexOf(grade ?? "");
it("validates all 13 builds against character, set and stat data", () => {
  const known = new Set(sets.map((s) => toGoodKey(s.name)));
  assert.equal(guides.size, 10);
  assert.equal([...guides.values()].flatMap((g) => g.builds).length, 13);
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
          assert.ok(
            "character" in s.needs
              ? Object.hasOwn(bases, s.needs.character)
              : Object.hasOwn(
                  stats[5][20],
                  s.needs.element.toLowerCase() + "_dmg_",
                ),
          );
      }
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
        artifacts: off ? null : artifacts,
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
        artifacts: null,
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
