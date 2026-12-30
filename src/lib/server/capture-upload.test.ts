/**
 * Companion app uploads: what a capture replaces, what it keeps, and what an
 * open tab sees afterwards.
 *
 * Run: pnpm exec tsx --test src/lib/server/capture-upload.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { get } from "svelte/store";
import type { Character } from "../definitions.ts";
import { goalsDocSpec } from "../sync/goals-doc.ts";
import { rosterDocSpec, type RosterDoc } from "../sync/roster-doc.ts";
import { memorySlotStorage } from "../sync/storage.ts";
import { createSyncedDoc } from "../sync/synced-doc.ts";
import type { SyncTransport } from "../sync/transport.ts";
import type { BaseRev } from "./account-doc.ts";
import {
  saveCapture,
  saveCaptureGoals,
  type CaptureTable,
} from "./capture-upload.ts";
import {
  createCharacterGoal,
  createWeaponGoal,
  parseGoalsState,
  toggleGoalStarred,
} from "../planner/calculator-goals.ts";
import { requireCapture } from "./validation/capture.ts";

const catalog = ["Albedo", "Bennett", "Zhongli"].map(
  (name) =>
    ({
      name_id: name,
      name,
      released_at: "2020-09-28",
    }) as unknown as Character,
);

const weapon = {
  key: "FavoniusSword",
  level: 90,
  ascension: 6,
  refinement: 3,
  location: "Bennett",
  lock: true,
};
const artifact = {
  setKey: "NoblesseOblige",
  slotKey: "flower",
  level: 20,
  rarity: 5,
  mainStatKey: "hp",
  location: "Bennett",
  lock: true,
  substats: [{ key: "critRate_", value: 3.9 }],
};
const bennett = (level: number) => ({
  key: "Bennett",
  level,
  constellation: 6,
  ascension: 6,
  talent: { auto: 1, skill: 9, burst: 10 },
});
const good = (level = 90) => ({
  format: "GOOD",
  version: 3,
  source: "Test",
  characters: [bennett(level)],
  weapons: [weapon],
  artifacts: [artifact],
});

/** One roster row with compare-and-swap writes. */
function fakeRow(initial: RosterDoc | null = null) {
  let row: Record<string, unknown> | null = initial && { roster: initial };
  let revN = initial ? 1 : 0;
  let writes = 0;
  let beforeWrite: (() => void) | undefined;
  const rev = () => (row ? `r${revN}` : null);
  const table: CaptureTable = {
    // Through JSON, as the database would return it.
    async read(_userId, column) {
      const data = row?.[column] ?? null;
      return {
        data: JSON.parse(JSON.stringify(data)),
        rev: rev(),
        error: null,
      };
    },
    async write(_userId, columns, baseRev: BaseRev) {
      const hook = beforeWrite;
      beforeWrite = undefined;
      hook?.();
      if (baseRev !== rev()) return { status: "conflict" };
      row = { ...row, ...columns };
      revN += 1;
      writes += 1;
      return { status: "written", rev: rev()! };
    },
  };
  return {
    table,
    roster: () => (row?.roster ?? []) as RosterDoc,
    row: () => row,
    rev,
    writes: () => writes,
    onNextWrite: (hook: () => void) => (beforeWrite = hook),
    put(roster: RosterDoc) {
      row = { ...row, roster };
      revN += 1;
    },
  };
}

const upload = (table: CaptureTable, body: Record<string, unknown> = good()) =>
  saveCapture(table, {
    userId: "u",
    catalog,
    capture: requireCapture(body, catalog),
  });

const entry = (doc: RosterDoc, id: string) => doc.find((e) => e.name_id === id);

const refused = (body: Record<string, unknown>) =>
  assert.throws(
    () => requireCapture(body, catalog),
    (err: { status?: number }) => err.status === 400,
  );

describe("requireCapture", () => {
  const example = (name: string) =>
    JSON.parse(
      readFileSync(new URL(`../../../docs/${name}`, import.meta.url), "utf8"),
    );

  it("still accepts the first format, which has no achievements", () => {
    const { achievements, ...current } = requireCapture(
      example("sync-upload.example.json"),
      catalog,
    );
    assert.ok(achievements);
    assert.deepEqual(
      requireCapture(example("sync-upload.v1.example.json"), catalog),
      { ...current, achievements: null },
    );
  });

  it("accepts the documented upload and retains its account fields", () => {
    const body = example("sync-upload.example.json");
    assert.deepEqual(requireCapture(body, catalog), {
      achievements: {
        finished: [{ id: 80001 }, { id: 80002, finishedAt: 1650000001 }],
        inProgress: [{ id: 81006, progress: 5, total: 65 }],
      },
      characters: new Map([
        [
          "Bennett",
          {
            key: "Bennett",
            level: 90,
            constellation: 6,
            ascension: 6,
            talents: { normal: 1, skill: 9, burst: 10 },
            weapon: {
              key: "FavoniusSword",
              level: 90,
              ascension: 6,
              refinement: 3,
            },
          },
        ],
      ]),
      weapons: [weapon],
      artifacts: [
        {
          ...artifact,
          level: 4,
          substats: [{ key: "critRate_", value: 3.5, initialValue: 3.5 }],
          totalRolls: 4,
          astralMark: false,
          elixirCrafted: true,
          unactivatedSubstats: [
            { key: "enerRech_", value: 5.5, initialValue: 5.5 },
          ],
        },
      ],
    });
  });

  it("refuses a file that would clear what is stored", () => {
    refused({ ...good(), format: "other" });
    refused({ ...good(), weapons: undefined });
    refused({ ...good(), artifacts: undefined });
    refused({ ...good(), characters: undefined });
    refused({ ...good(), characters: [] });
    refused({ ...good(), characters: [{ ...bennett(90), key: undefined }] });
    refused({
      ...good(),
      weapons: [],
      characters: [{ ...bennett(90), key: "Nobody" }],
    });
    // A held weapon must not stand in for a known character.
    refused({ ...good(), characters: [{ ...bennett(90), key: "Nobody" }] });
    refused({ ...good(), artifacts: [{ ...artifact, slotKey: "hat" }] });
    refused({ ...good(), weapons: [{ ...weapon, key: undefined }] });
  });

  it("refuses a number it can't read, and saves nothing", async () => {
    const server = fakeRow();
    await upload(server.table);
    const before = server.rev();
    for (const bad of [{ toString: null }, "x", null, undefined]) {
      const bodies = [
        { ...good(), characters: [{ ...bennett(90), level: bad }] },
        { ...good(), characters: [{ ...bennett(90), talent: { auto: bad } }] },
        { ...good(), characters: [{ ...bennett(90), talent: bad }] },
        { ...good(), weapons: [{ ...weapon, refinement: bad }] },
        { ...good(), artifacts: [{ ...artifact, level: bad }] },
        {
          ...good(),
          artifacts: [{ ...artifact, substats: [{ key: "hp", value: bad }] }],
        },
      ];
      for (const body of bodies) {
        await assert.rejects(
          async () => upload(server.table, body),
          (err: { status?: number }) => err.status === 400,
        );
      }
    }
    assert.equal(server.rev(), before);
  });

  it("refuses more items than the site stores", () => {
    refused({ ...good(), weapons: Array(2049).fill(weapon) });
  });
});

describe("saveCapture", () => {
  it("creates the first copy and owns only what was captured", async () => {
    const server = fakeRow();
    assert.deepEqual(await upload(server.table), {
      changed: true,
      error: null,
      roster: server.roster(),
    });
    const doc = server.roster();
    assert.equal(entry(doc, "Bennett")?.isOwned, true);
    assert.equal(entry(doc, "Bennett")?.progress?.talents.burst, 10);
    assert.equal(entry(doc, "Bennett")?.progress?.weapon?.refinement, 3);
    assert.equal(entry(doc, "Zhongli")?.isOwned, false);
  });

  it("stores the three lists and nothing else from the file", async () => {
    const server = fakeRow();
    await upload(server.table, {
      ...good(),
      gi_profile: { uid: "800000000" },
      gi_achievements: [1],
      weapons: [{ ...weapon, gi_guid: "secret" }],
    });
    assert.deepEqual(Object.keys(server.row()!).sort(), [
      "artifacts",
      "roster",
      "weapons",
    ]);
    const stored = JSON.stringify(server.row());
    assert.ok(!/gi_|800000000|secret/.test(stored));
  });

  it("the game wins over saved levels, and unlisted characters stay", async () => {
    const unlisted = { name_id: "Unlisted", isOwned: true, progress: null };
    const server = fakeRow([
      { name_id: "Albedo", isOwned: true, progress: null },
      { name_id: "Bennett", isOwned: false, progress: null },
      unlisted,
    ]);
    await upload(server.table);
    assert.equal(entry(server.roster(), "Albedo")?.isOwned, false);
    assert.equal(entry(server.roster(), "Bennett")?.progress?.level, 90);
    assert.deepEqual(entry(server.roster(), "Unlisted"), unlisted);
  });

  it("writes nothing when nothing changed", async () => {
    const server = fakeRow();
    await upload(server.table);
    const rev = server.rev();
    assert.equal((await upload(server.table)).changed, false);
    assert.equal(server.rev(), rev);
    const moved = { ...good(), artifacts: [{ ...artifact, level: 16 }] };
    assert.equal((await upload(server.table, moved)).changed, true);
  });

  it("starts again from a save that landed in between", async () => {
    const unlisted = { name_id: "Unlisted", isOwned: true, progress: null };
    const server = fakeRow([]);
    server.onNextWrite(() => server.put([unlisted]));
    assert.equal((await upload(server.table)).changed, true);
    assert.deepEqual(entry(server.roster(), "Unlisted"), unlisted);
    assert.equal(server.writes(), 1);
  });

  it("doesn't mix two copies when a save lands between its reads", async () => {
    for (const column of ["weapons", "artifacts"]) {
      const server = fakeRow();
      await upload(server.table, good(90));
      // Another capture: same gear, different characters.
      let raced = false;
      const table: CaptureTable = {
        ...server.table,
        async read(userId, col) {
          if (col === column && !raced) {
            raced = true;
            await upload(server.table, good(70));
          }
          return server.table.read(userId, col);
        },
      };
      assert.equal((await upload(table, good(90))).changed, true, column);
      assert.equal(
        entry(server.roster(), "Bennett")?.progress?.level,
        90,
        column,
      );
    }
  });

  it("reports an error after losing every attempt", async () => {
    const server = fakeRow([]);
    const table: CaptureTable = {
      ...server.table,
      write: async () => ({ status: "conflict" }),
    };
    const saved = await upload(table);
    assert.equal(saved.changed, false);
    assert.ok(saved.error);
  });
});

describe("a site tab open during uploads", () => {
  const edit = (doc: RosterDoc, level: number): RosterDoc =>
    doc.map((e) =>
      e.name_id === "Bennett" && e.progress
        ? { ...e, progress: { ...e.progress, level } }
        : e,
    );

  /** The real sync engine over the same row the upload writes. */
  function openTab(server: ReturnType<typeof fakeRow>) {
    let online = true;
    const transport: SyncTransport = {
      async read() {
        const { data, rev } = await server.table.read("u", "roster");
        return { status: "ok", wire: data, rev, account: "u" };
      },
      async write(wire, baseRev, _account, attach) {
        if (!online) return { status: "error", message: "offline" };
        const res = await server.table.write(
          "u",
          { roster: wire, ...attach },
          baseRev,
        );
        if (res.status === "written")
          return { status: "written", rev: res.rev };
        const { data, rev } = await server.table.read("u", "roster");
        return { status: "conflict", wire: data, rev };
      },
    };
    const tab = createSyncedDoc(rosterDocSpec, {
      storage: memorySlotStorage(),
      transport,
    });
    tab.setAccount("u");
    return { tab, online: (value: boolean) => (online = value) };
  }
  const level = (doc: RosterDoc) => entry(doc, "Bennett")?.progress?.level;

  it("with nothing unsaved, it takes each upload on its next read", async () => {
    const server = fakeRow();
    await upload(server.table, good(70));
    const { tab } = openTab(server);
    await tab.idle();
    for (const next of [80, 90]) {
      const before = get(tab.view).rev;
      await upload(server.table, good(next));
      await tab.refresh();
      const view = get(tab.view);
      assert.equal(view.status, "synced");
      assert.equal(level(view.data), next);
      assert.notEqual(view.rev, before);
    }
  });

  it("a save made from the old copy asks instead of undoing the upload", async () => {
    const server = fakeRow();
    await upload(server.table, good(70));
    const { tab } = openTab(server);
    await tab.idle();
    await upload(server.table, good(90));

    const result = await tab.commit(edit(get(tab.view).data, 71));
    assert.equal(result.status, "ask");
    assert.equal(level(server.roster()), 90);

    await tab.resolve("remote");
    assert.equal(level(get(tab.view).data), 90);
    // The next save starts from the upload, so it goes through.
    const next = await tab.commit(edit(get(tab.view).data, 72));
    assert.equal(next.status, "sent");
    assert.equal(level(server.roster()), 72);
  });

  it("an upload that only moved gear doesn't interrupt a save", async () => {
    const server = fakeRow();
    await upload(server.table, good(70));
    const { tab } = openTab(server);
    await tab.idle();
    for (const next of [71, 72]) {
      const gear = { ...artifact, level: next - 60 };
      await upload(server.table, {
        ...good(next === 71 ? 70 : 71),
        artifacts: [gear],
      });
      const result = await tab.commit(edit(get(tab.view).data, next));
      assert.equal(result.status, "sent");
      assert.equal(level(server.roster()), next);
      assert.deepEqual(server.row()!.artifacts, [gear]);
    }
  });

  it("an import carrying its own gear asks before replacing an upload's", async () => {
    const server = fakeRow();
    await upload(server.table, good(70));
    const { tab } = openTab(server);
    await tab.idle();
    const gear = { ...artifact, level: 12 };
    await upload(server.table, { ...good(70), artifacts: [gear] });

    const attach = { weapons: [], artifacts: [] };
    const next = edit(get(tab.view).data, 71);
    assert.equal((await tab.commit(next, { attach })).status, "ask");
    assert.deepEqual(server.row()!.artifacts, [gear]);

    assert.equal((await tab.resolve("local")).status, "sent");
    assert.deepEqual(server.row()!.artifacts, []);
    assert.equal(level(server.roster()), 71);
  });

  it("an unsent edit asks on the next read, and an idle upload doesn't", async () => {
    const server = fakeRow();
    await upload(server.table, good(70));
    const { tab, online } = openTab(server);
    await tab.idle();
    online(false);
    await tab.commit(edit(get(tab.view).data, 71));

    await upload(server.table, good(70));
    await tab.refresh();
    assert.equal(get(tab.view).status, "dirty", "same capture, no question");

    await upload(server.table, good(90));
    await tab.refresh();
    assert.equal(get(tab.view).status, "ask");
    assert.equal(level(server.roster()), 90);
  });
});

describe("saveCaptureGoals", () => {
  /** A goals row with compare-and-swap writes. */
  function goalsRow(goals: unknown[] | null) {
    let data = goals;
    let revN = 1;
    let writes = 0;
    let beforeWrite: (() => void) | undefined;
    const table: CaptureTable = {
      read: async () => ({
        data: JSON.parse(JSON.stringify(data)),
        rev: data && `r${revN}`,
        error: null,
      }),
      async write(_userId, columns, baseRev) {
        const hook = beforeWrite;
        beforeWrite = undefined;
        hook?.();
        if (baseRev !== `r${revN}`) return { status: "conflict" };
        data = columns.goals as unknown[];
        revN += 1;
        writes += 1;
        return { status: "written", rev: `r${revN}` };
      },
    };
    return {
      table,
      goals: () => parseGoalsState({ goals: data }).goals,
      writes: () => writes,
      onNextWrite: (hook: () => void) => (beforeWrite = hook),
      put(next: unknown[]) {
        data = next;
        revN += 1;
      },
    };
  }
  const costs = async () => ({
    weapons: [{ id: 11401, name: "Favonius Sword" }],
  });
  const raise = (table: CaptureTable, level = 90, names = costs) =>
    saveCaptureGoals(table, {
      userId: "u",
      catalog,
      capture: requireCapture(good(level), catalog),
      roster: [],
      costs: names,
    });

  it("raises only the uploaded element's goal, also when the file doesn't name it", async () => {
    const people = [
      ...catalog,
      { name_id: "PlayerBoy", name: "Traveler", released_at: "2020-09-28" },
    ] as unknown as Character[];
    const talents = (skill: number) => ({ auto: 1, skill, burst: 1 });
    const traveler = (key: string, skill: number) => ({
      ...good(),
      characters: [
        bennett(90),
        { ...bennett(90), key, talent: talents(skill) },
      ],
    });
    const server = fakeRow();
    const row = goalsRow([
      createCharacterGoal("PlayerBoy-Geo"),
      createCharacterGoal("PlayerBoy-Anemo"),
    ]);
    const skills = async (key: string, skill: number) => {
      const input = {
        userId: "u",
        catalog: people,
        capture: requireCapture(traveler(key, skill), people),
      };
      const { roster } = await saveCapture(server.table, input);
      assert.deepEqual(roster, server.roster());
      await saveCaptureGoals(row.table, { ...input, roster, costs });
      return row
        .goals()
        .map((g) => (g.kind === "character" ? g.start.talents.skill : 0));
    };
    assert.deepEqual(await skills("TravelerGeo", 6), [6, 1]);
    assert.deepEqual(await skills("Traveler", 9), [9, 1]);
    // The same upload again changes no roster, and still raises nothing else.
    assert.deepEqual(await skills("Traveler", 9), [9, 1]);
    assert.deepEqual(await skills("TravelerAnemo", 4), [9, 4]);
  });

  it("raises goals once, then has nothing to write", async () => {
    const row = goalsRow([
      createCharacterGoal("Bennett"),
      createCharacterGoal("Zhongli"),
    ]);
    assert.equal((await raise(row.table, 70)).changed, true);
    assert.equal((await raise(row.table, 70)).changed, false);
    assert.equal(row.writes(), 1);
    assert.equal((await raise(row.table, 80)).changed, true);
    assert.deepEqual(
      row.goals().map((g) => g.start.level),
      [80, 1],
    );
  });

  it("raises a weapon goal for the only copy, and waits if names can't load", async (t) => {
    t.mock.method(console, "error", () => {});
    const start = { level: 70, ascension: 4 };
    const row = goalsRow([
      createCharacterGoal("Bennett"),
      createWeaponGoal(11401, { start }),
    ]);
    const levels = () => row.goals().map((g) => g.start.level);
    const down = async () => {
      throw new Error("CDN down");
    };
    await raise(row.table, 80, down);
    assert.deepEqual(levels(), [80, 70]);
    assert.equal((await raise(row.table, 80)).changed, true);
    assert.deepEqual(levels(), [80, 90]);
    assert.equal((await raise(row.table, 80)).changed, false);
  });

  it("doesn't load weapon names without a weapon goal", async () => {
    const row = goalsRow([createCharacterGoal("Bennett")]);
    await raise(row.table, 80, () => assert.fail("loaded"));
  });

  it("writes nothing for a user without goals", async () => {
    const row = goalsRow(null);
    assert.deepEqual(await raise(row.table), { changed: false, error: null });
    assert.equal(row.writes(), 0);
  });

  it("keeps a goal saved from the site in between", async () => {
    const mine = createCharacterGoal("Bennett");
    const added = createCharacterGoal("Zhongli");
    const row = goalsRow([mine]);
    row.onNextWrite(() => row.put([mine, added]));
    assert.equal((await raise(row.table)).changed, true);
    assert.deepEqual(
      row.goals().map((g) => [g.id, g.start.level]),
      [
        [mine.id, 90],
        [added.id, 1],
      ],
    );
  });

  it("an open planner keeps its own edits and takes the new levels", async () => {
    const mine = createCharacterGoal("Bennett");
    const other = createCharacterGoal("Zhongli");
    const row = goalsRow([mine, other]);
    const tab = createSyncedDoc(goalsDocSpec, {
      storage: memorySlotStorage(),
      transport: {
        async read() {
          const { data, rev } = await row.table.read("u", "goals");
          return { status: "ok", wire: data, rev, account: "u" };
        },
        async write(wire, baseRev) {
          const res = await row.table.write("u", { goals: wire }, baseRev);
          if (res.status === "written")
            return { status: "written", rev: res.rev };
          const { data, rev } = await row.table.read("u", "goals");
          return { status: "conflict", wire: data, rev };
        },
      },
    });
    tab.setAccount("u");
    await tab.idle();

    // Two rounds: the second save starts from what the first one left.
    for (const level of [70, 80]) {
      await raise(row.table, level);
      const { data } = get(tab.view);
      const starred = data.goals.map(toggleGoalStarred);
      const saved = await tab.commit({ ...data, goals: starred });
      assert.equal(saved.status, "sent");
      assert.equal(row.goals()[0]?.start.level, level);
      assert.deepEqual(get(tab.view).data.goals, row.goals());
      const star = level === 70 ? true : undefined;
      assert.deepEqual(
        row.goals().map((g) => g.starred),
        [star, star],
      );
    }
  });
});
