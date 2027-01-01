/**
 * Goal changes from the companion app (ADR-0037).
 *
 * The rule, on random orders of changes with site saves and uploads landing
 * between a change's read and its write: only the part that was changed
 * changes, everything another save wrote stays, a target is never behind its
 * start, and sending a change again does nothing.
 *
 * Run: pnpm exec tsx --test src/lib/server/goal-edit.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Character } from "../definitions.ts";
import {
  createCharacterGoal,
  createWeaponGoal,
  parseGoalsState,
  MAX_CALCULATOR_GOALS,
} from "../planner/calculator-goals.ts";
import {
  appendAuditSuggestions,
  auditRowPlannerState,
  type AuditSuggestionRow,
} from "../planner/audit-planner-goals.ts";
import type { GoalEdit } from "../planner/goal-edit.ts";
import { goalsAfterRoster } from "../planner/goals-from-roster.ts";
import { parseRosterDoc, rosterOwnedFrom } from "../sync/roster-doc.ts";
import { prng } from "../testing/prng.ts";
import type { CalculatorGoal } from "../types/calculator-goals.ts";
import type { CharacterIndex } from "../types/investment.ts";
import type { UpgradeCostsCatalog } from "../types/upgrade-costs.ts";
import {
  goalChoices,
  saveGoalEdit,
  type GoalEditSources,
} from "./goal-edit.ts";

const track = { proudSkillGroupId: 0, levels: [] };
const promotes = [20, 40, 50, 60, 70, 80, 90].map(
  (unlockMaxLevel, promoteLevel) => ({
    promoteLevel,
    unlockMaxLevel,
    mora: 0,
    items: [],
  }),
);
const character = (name_id: string, name: string) => ({
  name_id,
  game_id: 1,
  name,
  element: "Pyro",
  avatarPromoteId: 1,
  promotes,
  talents: { normal: track, skill: track, burst: track },
});
const weapon = (id: number, name: string) => ({
  id,
  name,
  rankLevel: 5,
  weaponPromoteId: 1,
  icon: "",
  promotes,
});
const catalog: UpgradeCostsCatalog = {
  characters: [
    character("Albedo", "Albedo"),
    character("Hutao", "Hu Tao"),
    character("PlayerBoy-Pyro", "Traveler (Pyro)"),
  ],
  weapons: [weapon(11501, "Aquila Favonia"), weapon(13501, "Staff of Homa")],
  materials: {},
  curves: {
    avatarLevelExp: [],
    weaponLevelExpByRarity: {},
    avatarExpItems: [],
    weaponExpItems: [],
  },
};
const rows = ["Albedo", "Hutao", "PlayerBoy"].map(
  (name_id) =>
    ({
      name_id,
      name: name_id === "Hutao" ? "Hu Tao" : name_id,
      released_at: "2020-09-28",
    }) as unknown as Character,
);
const hutao = {
  level: 80,
  ascension: 5,
  constellation: 1,
  talents: { normal: 6, skill: 8, burst: 7 },
  weapon: null,
};
const roster = [
  { name_id: "Albedo", isOwned: false, progress: null },
  { name_id: "Hutao", isOwned: true, progress: hutao },
];
const homa = {
  key: "StaffOfHoma",
  level: 70,
  ascension: 5,
  refinement: 1,
  location: "",
  lock: true,
};

/** Goals behind compare-and-swap, with a hook between a read and its write. */
function server(goals: CalculatorGoal[] | null = []) {
  let stored = goals;
  let revN = 1;
  let writes = 0;
  let between: (() => void) | null = null;
  const rev = () => (stored ? `r${revN}` : null);
  const sources: GoalEditSources = {
    goals: {
      async read() {
        return { data: structuredClone(stored), rev: rev(), error: null };
      },
      async write(_userId, columns, baseRev) {
        const hook = between;
        between = null;
        hook?.();
        if (baseRev !== rev()) return { status: "conflict" };
        put(columns.goals as CalculatorGoal[]);
        writes++;
        return { status: "written", rev: rev()! };
      },
    },
    roster: {
      async read(_userId, column) {
        const data = column === "roster" ? roster : [homa];
        return { data, rev: "r", error: null };
      },
    },
    catalog: async () => catalog,
    characters: async () => rows,
    builds: async () => null,
    audit: async () => assert.fail("ordinary edits must not read Audit"),
  };
  const put = (next: CalculatorGoal[]) => {
    stored = structuredClone(next);
    revN++;
  };
  return {
    sources,
    put,
    goals: () => stored ?? [],
    writes: () => writes,
    race: (hook: () => void) => (between = hook),
    raced: () => between === null,
    edit: (edit: GoalEdit) => saveGoalEdit(sources, { userId: "u", edit }),
  };
}

const add = (id: string, item = "Hutao"): GoalEdit => ({
  edit: "add",
  id,
  kind: /^\d/.test(item) ? "weapon" : "character",
  item,
});

function targetAtLeastStart(goal: CalculatorGoal) {
  const axes = (config: CalculatorGoal["start"]) => [
    config.level,
    config.ascension,
    ...("talents" in config ? Object.values(config.talents) : []),
  ];
  const start = axes(goal.start);
  return axes(goal.target).every((to, i) => to >= start[i]);
}

describe("saveGoalEdit", () => {
  it("starts a new goal where the roster and bag are, starred", async () => {
    const s = server(null);
    assert.equal((await s.edit(add("a"))).status, "ok");
    assert.equal((await s.edit(add("b", "13501"))).status, "ok");
    const [a, b] = s.goals();
    assert.equal(a.id, "a");
    assert.equal(a.starred, true);
    assert.deepEqual(a.start, {
      level: 80,
      ascension: 5,
      talents: hutao.talents,
    });
    assert.deepEqual(b.start, { level: 70, ascension: 5 });
    assert.ok(s.goals().every(targetAtLeastStart));
  });

  it("aims a new goal where Builds suggests, unless that is outdated", async () => {
    const builds = {
      talent_importance: { teams: 5, skill: { tier: "high" } },
      level_importance: { teams: 5, tier: "high" },
    } as unknown as CharacterIndex;
    for (const [summary, skill] of [
      [builds, 9],
      [{ ...builds, upToDate: false }, 1],
    ] as const) {
      const s = server();
      s.sources.builds = async (key) => {
        assert.equal(key, "Albedo");
        return summary;
      };
      await s.edit(add("a", "Albedo"));
      const [goal] = s.goals();
      assert.ok(goal.kind === "character");
      assert.equal(goal.target.talents.skill, skill);
    }
    const s = server();
    s.sources.builds = async () => Promise.reject(new Error("CDN down"));
    assert.equal((await s.edit(add("a", "Albedo"))).status, "ok");
  });

  it("aims an owned character without Builds at the default, and suggests nothing when the read fails", async () => {
    const talents = { normal: 1, skill: 1, burst: 1 };
    const owned = [
      {
        name_id: "Hutao",
        isOwned: true,
        progress: { ...hutao, level: 70, ascension: 4, talents },
      },
    ];
    for (const [builds, level, ascension] of [
      [async () => null, 70, 4],
      [async () => Promise.reject(new Error("CDN down")), 90, 6],
    ] as const) {
      const s = server();
      s.sources.builds = builds;
      s.sources.roster.read = async (_userId, column) => ({
        data: column === "roster" ? owned : [],
        rev: "r",
        error: null,
      });
      assert.equal((await s.edit(add("a"))).status, "ok");
      assert.deepEqual(s.goals()[0].target, { level, ascension, talents });
    }
  });

  it("refuses what the planner can't do, and saves nothing", async () => {
    const full = Array.from({ length: MAX_CALCULATOR_GOALS }, (_, i) =>
      createCharacterGoal("Albedo", { id: `g${i}` }),
    );
    const s = server(full);
    const levels = { level: 90, ascension: 6 };
    const talents = { normal: 9, skill: 9, burst: 9 };
    assert.equal((await s.edit(add("new"))).status, "refused");
    // Sent again, an add that worked is fine at the limit too.
    assert.equal((await s.edit(add("g3"))).status, "ok");
    assert.equal(
      (
        await s.edit({
          edit: "target",
          id: "g3",
          kind: "weapon",
          target: levels,
        })
      ).status,
      "refused",
    );
    s.put([
      createCharacterGoal("Nobody", { id: "a" }),
      createWeaponGoal(1, { id: "b" }),
    ]);
    const before = s.goals();
    for (const edit of [
      add("new", "Nobody"),
      add("new", "1"),
      {
        edit: "target",
        id: "a",
        kind: "character",
        target: { ...levels, talents },
      },
      { edit: "target", id: "b", kind: "weapon", target: levels },
    ] as GoalEdit[]) {
      assert.equal((await s.edit(edit)).status, "refused");
    }
    assert.deepEqual(s.goals(), before);
    assert.equal(s.writes(), 0);
  });

  it("says when the goal is gone, also if that happens meanwhile", async () => {
    const goal = createCharacterGoal("Hutao", { id: "a" });
    const s = server([goal]);
    s.race(() => s.put([]));
    const star: GoalEdit = { edit: "star", id: "a", starred: true };
    assert.equal((await s.edit(star)).status, "gone");
    assert.equal((await s.edit({ edit: "remove", id: "a" })).status, "ok");
    assert.deepEqual(s.goals(), []);
    assert.equal(s.writes(), 0);
  });

  it("reports an error after losing every attempt", async () => {
    const goal = createCharacterGoal("Hutao", { id: "a" });
    const s = server([goal]);
    s.sources.goals.write = async () => ({ status: "conflict" });
    const star: GoalEdit = { edit: "star", id: "a", starred: true };
    assert.equal((await s.edit(star)).status, "error");
    s.sources.goals.read = async () => ({
      data: null,
      rev: null,
      error: new Error("down"),
    });
    assert.equal((await s.edit(star)).status, "error");
    // Never an add on top of a roster that couldn't be read.
    const t = server([]);
    t.sources.roster.read = async () => ({
      data: null,
      rev: null,
      error: new Error("down"),
    });
    assert.equal((await t.edit(add("a"))).status, "error");
    assert.deepEqual(t.goals(), []);
  });

  it("changes only its own part, whatever else is saved in between", async () => {
    const seeds = process.env.FUZZ_SEED
      ? [Number(process.env.FUZZ_SEED)]
      : Array.from({ length: 300 }, (_, i) => i + 1);
    for (const seed of seeds) await run(seed);
  });
});

async function run(seed: number) {
  const { next, int } = prng(seed);
  const log: string[] = [];
  const s = server([]);
  let ids = 0;
  const pick = <T>(items: readonly T[]) => items[int(items.length)];
  const talent = () => 1 + int(10);
  const randomTarget = () => ({
    level: 1 + int(90),
    ascension: int(7),
    talents: { normal: talent(), skill: talent(), burst: talent() },
  });

  /** Another tab, device or upload saves the list. Null when it can't. */
  function otherSave() {
    const goals = s.goals();
    const goal = goals.length ? pick(goals) : null;
    const roll = int(5);
    if (roll === 0 && goals.length < MAX_CALCULATOR_GOALS) {
      log.push("  site add");
      s.put([...goals, createCharacterGoal("Albedo", { id: `s${++ids}` })]);
    } else if (roll === 1 && goal) {
      log.push(`  site remove ${goal.id}`);
      s.put(goals.filter((g) => g !== goal));
    } else if (roll === 2 && goal) {
      log.push(`  site star ${goal.id}`);
      const { starred, ...rest } = goal;
      const flipped = starred ? rest : { ...rest, starred: true as const };
      s.put(goals.map((g) => (g === goal ? flipped : g)));
    } else if (goal) {
      log.push(`  upload raises ${goal.id}`);
      const start = {
        ...goal.start,
        level: Math.min(goal.target.level, goal.start.level + 1),
      };
      s.put(
        goals.map((g) => (g === goal ? { ...g, start } : g)) as typeof goals,
      );
    }
  }

  for (let step = 0; step < 25; step++) {
    const goals = s.goals();
    const known = goals.length && next() < 0.9 ? pick(goals) : null;
    const id = known?.id ?? "gone";
    const roll = int(4);
    const { talents, ...levels } = randomTarget();
    const edit: GoalEdit =
      roll === 0
        ? add(`a${++ids}`, pick(["Hutao", "Albedo", "PlayerBoy", "13501"]))
        : roll === 1
          ? { edit: "remove", id }
          : roll === 2
            ? { edit: "star", id, starred: next() < 0.5 }
            : known?.kind === "weapon"
              ? { edit: "target", id, kind: "weapon", target: levels }
              : {
                  edit: "target",
                  id,
                  kind: "character",
                  target: { ...levels, talents },
                };
    log.push(JSON.stringify(edit));
    const why = () => `seed ${seed}:\n${log.join("\n")}`;

    // What the list is just before the write that lands.
    let before = structuredClone(goals);
    if (next() < 0.6) {
      s.race(() => {
        otherSave();
        before = structuredClone(s.goals());
      });
    }
    const writes = s.writes();
    const result = await s.edit(edit);
    if (!s.raced()) s.race(() => {});
    const after = structuredClone(s.goals());

    const old = before.find((g) => g.id === edit.id);
    const now = after.find((g) => g.id === edit.id);
    const others = (list: CalculatorGoal[]) =>
      list.filter((g) => g.id !== edit.id);
    assert.deepEqual(others(after), others(before), why());
    assert.equal(new Set(after.map((g) => g.id)).size, after.length, why());
    if (edit.edit === "remove") {
      assert.equal(result.status, "ok", why());
      assert.equal(now, undefined, why());
    } else if (edit.edit === "add") {
      assert.equal(result.status, "ok", why());
      assert.ok(now && targetAtLeastStart(now), why());
    } else if (!old) {
      assert.equal(result.status, "gone", why());
      assert.equal(now, undefined, why());
    } else if (edit.edit === "star") {
      assert.ok(now, why());
      assert.equal(!!now.starred, edit.starred, why());
      assert.deepEqual({ ...now, starred: 0 }, { ...old, starred: 0 }, why());
    } else {
      assert.ok(now && targetAtLeastStart(now), why());
      assert.equal(now.starred, old.starred, why());
      assert.ok(now.start.level >= old.start.level, why());
      const { level } = edit.target;
      assert.ok(now.target.level >= Math.max(level, old.start.level), why());
    }

    // Sent again, nothing changes and nothing is written.
    const sent = s.writes();
    assert.ok(sent - writes <= 1, why());
    assert.equal((await s.edit(edit)).status, result.status, why());
    assert.deepEqual(s.goals(), after, why());
    assert.equal(s.writes(), sent, why());
  }
}

/** Runs an upload's steps at random points while the app adds a goal. */
async function addDuringUpload(seed: number) {
  const { int } = prng(seed);
  // A copy at level 90 would mean the goal is for another one.
  const [item, top] = seed % 2 ? ["Hutao", 90] : ["13501", 88];
  const s = server([]);
  const real = structuredClone({ hutao, homa });
  let rosterRev = 1;
  const doc = () => [{ name_id: "Hutao", isOwned: true, progress: real.hutao }];
  const { read, write } = s.sources.goals;
  let raising: Awaited<ReturnType<typeof read>> | null = null;
  const levels = [
    [84, 6],
    [top, 6],
  ];
  /** The roster, then the goals read, then written, as `saveCaptureGoals`. */
  const steps = levels.flatMap(([level, ascension]) => {
    const raise = async () => (raising = await read("u", "goals"));
    return [
      async () => {
        Object.assign(real.hutao, { level, ascension });
        Object.assign(real.homa, { level, ascension });
        rosterRev++;
      },
      raise,
      async () => {
        for (;;) {
          const stored = parseGoalsState({ goals: raising!.data });
          const owned = rosterOwnedFrom(rows, parseRosterDoc(doc()));
          const raised = goalsAfterRoster(stored, owned, {
            bag: [real.homa],
            catalog: catalog.weapons,
          });
          if (raised === stored) return;
          const { goals } = raised;
          const saved = await write("u", { goals }, raising!.rev);
          if (saved.status === "written") return;
          await raise();
        }
      },
    ];
  });
  /** An open tab saves too, so any write can lose. */
  let tabSaves = 2;
  // One step at a time, though the add makes some reads together.
  let last = Promise.resolve();
  const advance = () =>
    (last = last.then(async () => {
      for (let n = int(3); n > 0; n--) await steps.shift()?.();
      if (tabSaves && int(4) === 0) {
        tabSaves--;
        s.put(s.goals());
      }
    }));
  s.sources.goals = {
    read: async (...args) => (await advance(), read(...args)),
    write: async (...args) => (await advance(), write(...args)),
  };
  s.sources.roster.read = async (_userId, column) => {
    await advance();
    const data = structuredClone(column === "roster" ? doc() : [real.homa]);
    return { data, rev: `r${rosterRev}`, error: null };
  };
  s.sources.builds = async () => (await advance(), null);

  assert.equal((await s.edit(add("a", item))).status, "ok");
  while (steps.length) await steps.shift()!();
  const [goal] = s.goals();
  const at = [goal.start.level, goal.start.ascension];
  assert.deepEqual(at, [top, 6], `seed ${seed}: old levels`);
  assert.ok(targetAtLeastStart(goal), `seed ${seed}`);
}

describe("an upload while a goal is added", () => {
  it("leaves the new goal at the uploaded levels, in any order", async () => {
    for (let seed = 1; seed <= 1000; seed++) await addDuringUpload(seed);
  });

  it("doesn't miss one that lands while the target is looked up", async () => {
    const s = server([]);
    let level = 80;
    s.sources.roster.read = async (_userId, column) => {
      const progress = { ...hutao, level, ascension: 6 };
      const row = { name_id: "Hutao", isOwned: true, progress };
      const data = column === "roster" ? [row] : [];
      return { data, rev: `r${level}`, error: null };
    };
    s.sources.builds = async () => {
      level = 90;
      return null;
    };
    await s.edit(add("a"));
    assert.equal(s.goals()[0].start.level, 90);
    assert.equal(s.writes(), 1);
  });
});

describe("goalChoices", () => {
  it("lists every character and weapon, owned first", async () => {
    const { choices } = await goalChoices(server().sources, "u");
    assert.deepEqual(
      choices.map(({ kind, item, owned }) => [kind, item, owned]),
      [
        ["character", "Hutao", true],
        ["character", "PlayerBoy-Pyro", true],
        ["weapon", "13501", true],
        ["character", "Albedo", false],
        ["weapon", "11501", false],
      ],
    );
  });

  it("offers only what an add accepts", async () => {
    const s = server();
    const { choices } = await goalChoices(s.sources, "u");
    for (const { kind, item } of choices) {
      const edit: GoalEdit = { edit: "add", id: item, kind, item };
      assert.equal((await s.edit(edit)).status, "ok", item);
    }
    assert.equal(s.goals().length, choices.length);
  });
});

for (const path of ["site", "app"])
  it(`${path} Audit adds only the selected Traveler element, once`, async () => {
    const elements = ["Anemo", "Geo", "Pyro"];
    const costs = {
      ...catalog,
      characters: elements.map((element) => ({
        ...character(`PlayerBoy-${element}`, "Traveler"),
        element,
      })),
    };
    const { int } = prng(254);
    for (const nameId of ["PlayerBoy", "PlayerGirl"]) {
      for (const element of elements) {
        const steps = [{ kind: "level", current: 70, target: 90 }] as const;
        const row = {
          nameId,
          kitId: `${nameId}-${element}`,
          weaponKey: null,
          builds: null,
          grade: { adviceSteps: steps },
        } as unknown as AuditSuggestionRow;
        const other = elements.filter((e) => e !== element);
        if (int(2)) other.reverse();
        const goals = other.map((e) => createCharacterGoal(`PlayerBoy-${e}`));
        const inventory = { owned: [], weapons: null, rev: "r" };
        const original = structuredClone(goals);
        const db = server(goals);
        db.sources.catalog = async () => costs;
        db.sources.audit = async () =>
          ({
            data: { inventory, next: [row] },
            error: null,
          }) as unknown as Awaited<ReturnType<GoalEditSources["audit"]>>;
        let state = parseGoalsState({ goals });
        for (const expected of ["add", "in_planner"]) {
          if (path === "site") {
            assert.equal(auditRowPlannerState(state, costs, row), expected);
            state = appendAuditSuggestions(
              state,
              costs,
              [row],
              inventory,
            ).state;
          } else
            assert.equal(
              (
                await saveGoalEdit(db.sources, {
                  userId: "u",
                  edit: { edit: "audit", ids: [nameId] },
                })
              ).status,
              "ok",
            );
          const saved = path === "site" ? state.goals : db.goals();
          assert.deepEqual(saved.slice(0, 2), original);
          assert.equal(saved.length, 3);
          const added = saved[2];
          assert.equal(
            added.kind === "character" && added.name_id,
            `PlayerBoy-${element}`,
          );
        }
        if (path === "app") assert.equal(db.writes(), 1);
      }
    }
  });
