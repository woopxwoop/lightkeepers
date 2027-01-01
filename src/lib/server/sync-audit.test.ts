import assert from "node:assert/strict";
import { it } from "node:test";
import type { Character } from "../definitions.ts";
import {
  createCharacterGoal,
  MAX_CALCULATOR_GOALS,
} from "../planner/calculator-goals.ts";
import { prng } from "../testing/prng.ts";
import type { CalculatorGoal } from "../types/calculator-goals.ts";
import type { CharacterIndex } from "../types/investment.ts";
import type { UpgradeCostsCatalog } from "../types/upgrade-costs.ts";
import type { TierListPayload } from "../boards/tierlist.ts";
import { saveGoalEdit, type GoalEditSources } from "./goal-edit.ts";
import type { GoalsTable } from "./goals-write.ts";
import { readAudit, saveAuditIgnored, syncAudit } from "./sync-audit.ts";
import { requireGoalEdit } from "./validation/goals.ts";

function table<T>(column: string, initial: T[]) {
  let data = initial;
  let rev = 0;
  const doc: GoalsTable = {
    async read(user, key) {
      assert.equal(user, "u");
      assert.equal(key, column);
      return { data, rev: String(rev), error: null };
    },
    async write(user, cols, base) {
      assert.equal(user, "u");
      if (base !== String(rev)) return { status: "conflict" };
      data = cols[column] as T[];
      return { status: "written", rev: String(++rev) };
    },
  };
  return {
    doc,
    get: () => data,
    rev: () => rev,
    race(next: T[]) {
      const write = doc.write;
      doc.write = async (...args) => {
        doc.write = write;
        data = next;
        rev++;
        return write(...args);
      };
    },
  };
}

const ids = ["Furina", "Yelan", "Bennett", "Albedo"];
const promotes = [20, 40, 50, 60, 70, 80, 90].map(
  (unlockMaxLevel, promoteLevel) => ({
    unlockMaxLevel,
    promoteLevel,
    mora: 0,
    items: [],
  }),
);
const catalog = {
  characters: ids.map((name_id) => ({ name_id, name: name_id, promotes })),
  weapons: [{ name: "Staff of Homa", id: 13501, promotes }],
} as unknown as UpgradeCostsCatalog;
const summary = {
  guide_priority: {
    talent_priority: ["burst", "skill", "auto"],
    talent_min: { burst: 9, skill: 8 },
  },
  weapons: [],
  weapon_level_importance: {
    weapons: [
      {
        key: "StaffOfHoma",
        teams: 3,
        tier: "solid",
        mean_pct_drop: 5,
        median_pct_drop: 5,
      },
    ],
  },
} as unknown as CharacterIndex;

function account(levels: number[], flags: string[] = [], weapons = false) {
  const goals = table<CalculatorGoal>("goals", []);
  const ignored = table("ignored", flags);
  const roster = levels.map((level, i) => ({
    name_id: ids[i],
    isOwned: true,
    progress: level
      ? {
          level,
          ascension: level === 90 ? 6 : 5,
          constellation: 0,
          talents: { normal: 1, skill: 8, burst: 9 },
          weapon: null,
        }
      : null,
  }));
  const sources: GoalEditSources = {
    goals: goals.doc,
    characters: async () =>
      ids.map(
        (name_id) =>
          ({ name_id, name: name_id, released_at: "2020-09-28" }) as Character,
      ),
    catalog: async () => catalog,
    builds: async () => null,
    roster: {
      async read(user, key) {
        assert.equal(user, "u");
        assert.ok(["roster", "weapons", "artifacts"].includes(key));
        return {
          data:
            key === "roster"
              ? roster
              : weapons && key === "weapons"
                ? [
                    {
                      key: "StaffOfHoma",
                      level: 70,
                      ascension: 4,
                      refinement: 1,
                      location: "Furina",
                      lock: true,
                    },
                  ]
                : [],
          rev: "r",
          error: null,
        };
      },
    },
    audit: (user) =>
      readAudit(
        {
          ...sources,
          ignored: ignored.doc,
          index: async () => ({
            characters: Object.fromEntries(ids.map((id) => [id, summary])),
          }),
          tierList: async () =>
            ({
              usageByNameId: { Furina: 5, Yelan: 20, Albedo: 7, Bennett: 12 },
            }) as unknown as TierListPayload,
        },
        user,
      ),
  };
  return {
    goals,
    ignored,
    sources,
    async view() {
      const { data } = await syncAudit(sources, "u");
      assert.ok(data);
      return data;
    },
    edit: (body: Record<string, unknown>) =>
      saveGoalEdit(sources, { userId: "u", edit: requireGoalEdit(body) }),
  };
}

it("sends ascension-only gaps, the equipped copy and the guide's talent order without artifacts", async () => {
  const a = account([80, 80, 90, 0], [], true);
  const view = await a.view();
  assert.equal(view.skipped, 1);
  const row = view.buildNext[1]!;
  assert.equal(row.id, "Furina");
  assert.deepEqual(row.level, {
    current: 80,
    target: 80,
    cap: 80,
    targetCap: 90,
    reached: false,
    icon: null,
  });
  assert.equal(row.weapon?.current, 70);
  assert.equal(row.weapon?.target, 90);
  assert.deepEqual(
    row.talents.map((t) => t.kind),
    ["burst", "skill", "normal"],
  );
  assert.equal(row.usage, "5.0%");
  assert.doesNotMatch(JSON.stringify(view), /artifact|main_stats|adviceSteps/i);
  assert.equal(
    (await a.edit({ edit: "audit", ids: ["Unknown", "Furina", "Furina"] }))
      .status,
    "ok",
  );
  const [character, weapon] = a.goals.get();
  assert.equal(character?.kind, "character");
  assert.equal(weapon?.kind, "weapon");
  assert.equal(weapon?.start.level, 70);
  assert.equal((await a.view()).buildNext[1]?.planner, "in_planner");
  assert.equal((await a.edit({ edit: "audit", ids: ["Furina"] })).status, "ok");
  assert.equal(a.goals.rev(), 1);
});

it("keeps desktop 0.3 edits working before and after an audit add and a racing site save", async () => {
  const a = account([80, 80, 80, 90], ["Bennett"]);
  await a.edit({ edit: "add", id: "old", kind: "character", item: "Yelan" });
  a.goals.race([
    ...a.goals.get(),
    createCharacterGoal("Albedo", { id: "site" }),
  ]);
  await a.edit({
    edit: "audit",
    ids: ["Furina", "Unknown", "Bennett", "Albedo", "Yelan"],
  });
  await a.edit({ edit: "star", id: "old", starred: false });
  assert.deepEqual(
    a.goals.get().map((g) => g.kind === "character" && g.name_id),
    ["Yelan", "Albedo", "Furina"],
  );
  assert.equal(!!a.goals.get()[0]?.starred, false);
  await a.edit({ edit: "remove", id: "old" });
  assert.equal(a.goals.get().length, 2);
});

it("on random rosters only requested, owned, checked gaps are added, in rank order up to the cap", async () => {
  const { int } = prng(831);
  for (let i = 0; i < 100; i++) {
    const levels = ids.map(() => [0, 80, 90][int(3)]!);
    const flags = ids.filter(() => int(4) === 0);
    const a = account(levels, flags);
    const view = await a.view();
    const ranked = ["Yelan", "Bennett", "Albedo", "Furina"].filter(
      (id) => !flags.includes(id),
    );
    const expected = (level: number) =>
      ranked.filter((id) => levels[ids.indexOf(id)] === level);
    assert.deepEqual(
      view.buildNext.map((r) => r.id),
      expected(80),
    );
    assert.deepEqual(
      view.onTrack.map((r) => r.id),
      expected(90),
    );
    assert.deepEqual(
      view.ignored.map((r) => r.id),
      flags.sort(),
    );
    const requested = ids.filter(() => int(2));
    const room = int(5);
    const others = Array.from({ length: MAX_CALCULATOR_GOALS - room }, (_, i) =>
      createCharacterGoal("Other", { id: String(i) }),
    );
    a.goals.race(others);
    const batch = { edit: "audit", ids: [...requested, "Unknown"] };
    await a.edit(batch);
    await a.edit(batch);
    const wanted = expected(80)
      .filter((id) => requested.includes(id))
      .slice(0, room);
    if (!a.goals.rev()) {
      assert.deepEqual(wanted, []);
      continue;
    }
    assert.deepEqual(a.goals.get().slice(0, others.length), others);
    assert.deepEqual(
      a.goals
        .get()
        .slice(others.length)
        .map((g) => g.kind === "character" && g.name_id),
      wanted,
    );
  }
});

it("ignore and undo preserve another device's flags across reloads and retries", async () => {
  const { int } = prng(99);
  const a = account([80, 80, 90, 90]);
  const expected = new Set<string>();
  for (let i = 0; i < 100; i++) {
    const id = ids[int(ids.length)]!;
    const ignored = !!int(2);
    if (expected.has(id) !== ignored) {
      expected.add("Other" + i);
      a.ignored.race([...expected]);
    }
    if (ignored) expected.add(id);
    else expected.delete(id);
    for (let n = 0; n < 2; n++) {
      assert.equal(
        (await saveAuditIgnored(a.ignored.doc, "u", { id, ignored })).error,
        null,
      );
      assert.deepEqual(a.ignored.get(), [...expected].sort());
      assert.deepEqual(
        (await a.view()).ignored.map((r) => r.id),
        ids.filter((id) => expected.has(id)).sort(),
      );
    }
  }
});

it("keeps unknown levels out of On track and refuses an overflowing ignore list", async () => {
  assert.equal((await account([]).view()).hasRoster, false);
  const a = account(
    [0],
    Array.from({ length: 256 }, (_, i) => String(i)),
  );
  assert.equal((await a.view()).onTrack.length, 0);
  assert.equal(
    (
      await saveAuditIgnored(a.ignored.doc, "u", {
        id: "Furina",
        ignored: true,
      })
    ).full,
    true,
  );
  assert.equal(a.ignored.rev(), 0);
});
