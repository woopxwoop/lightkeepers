/**
 * Randomized goal edits across client versions and the guest slot.
 *
 * `synced-doc.fuzz.test.ts` covers interleavings, but its edits only add, so
 * it cannot see a merge that deletes. This one uses the real goals spec and
 * cap, real removals, and these actors on one account:
 *
 * - a current tab (100-goal cap, sends `goalLimit`) that also signs out,
 *   edits as a guest, and signs back in (the guest-vs-cloud question);
 * - an old tab from before the cap was raised (shows 64, sends no limit),
 *   on another device so it has its own storage;
 * - another device writing straight to the server;
 * - companion app uploads, which raise every goal's start on the server;
 * - single goal changes and batches added by the companion app.
 *
 * The fake server applies the route's rule (`goalsForClientWrite`).
 *
 * Invariant: a goal that reached the server is still there at the end
 * unless some actor deliberately deleted it (removed it, or answered a
 * question for the other side). Checked after a final round in which every
 * tab refreshes and saves twice: two saves in a row, since a bug can hide
 * behind a first save that works. An uploaded level also stays, since no
 * actor here edits levels (answering a question may drop it).
 *
 * Then the account is deleted and the person signs in again as a new one: what
 * this browser showed, and what it had saved while signed out, must all reach
 * the new account, or still be in this browser when it asks which copy to keep.
 *
 * Known gaps, not modelled: the old tab really keeps its whole copy of a goal
 * both sides changed, so starring there can undo an uploaded level until the
 * next upload. And an old and a current tab on the SAME device share
 * storage, and the old tab can store its cut-down list there.
 *
 * Replay: `FUZZ_SEED=<seed> pnpm exec tsx --test src/lib/sync/goals.fuzz.test.ts`.
 * Tuning: `FUZZ_COUNT=1 FUZZ_RUNS=150 ...` runs every seed and prints how many
 * fail. Break a fix on purpose and check that it fails often, so the default
 * run count catches it.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { get } from "svelte/store";
import {
  appendGoal,
  createCharacterGoal,
  goalsForClientWrite,
  LEGACY_MAX_CALCULATOR_GOALS,
  MAX_CALCULATOR_GOALS,
  parseGoalsState,
  removeGoal,
  replaceGoal,
  toggleGoalStarred,
} from "../planner/calculator-goals.ts";
import type {
  CalculatorGoal,
  CalculatorGoalsState,
} from "../types/calculator-goals.ts";
import type { UpgradeCostsCatalog } from "../types/upgrade-costs.ts";
import { withGoalLimit } from "../app/goals-sync.ts";
import { goalsDocSpec, mergeGoals } from "./goals-doc.ts";
import { applyGoalEdit, type GoalEdit } from "../planner/goal-edit.ts";
import { memorySlotStorage } from "./storage.ts";
import {
  createSyncedDoc,
  defineSyncedDocSpec,
  type SyncedDoc,
} from "./synced-doc.ts";
import type { SyncTransport } from "./transport.ts";

// 40 runs take a few seconds. Each bug this was checked against (the guest
// question's merge base, an old tab's save with and without the 409) fails
// on about a quarter or more of seeds.
const RUNS = Number(process.env.FUZZ_RUNS ?? 40);
const STEPS = 60;
const LEGACY = LEGACY_MAX_CALCULATOR_GOALS;

/** Just enough for the app to add this character. */
const catalog = {
  characters: [{ name_id: "Hutao", name: "Hu Tao", promotes: [] }],
  weapons: [],
} as unknown as UpgradeCostsCatalog;

/** Deterministic PRNG (mulberry32). */
function prng(seed: number) {
  let t = seed >>> 0;
  const next = () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int: (n: number) => Math.floor(next() * n),
    pick: <T>(items: readonly T[]): T =>
      items[Math.floor(next() * items.length)],
    chance: (p: number) => next() < p,
  };
}

/** The goals spec as clients before the raise ran it: first 64 goals only. */
function legacyParse(raw: unknown): CalculatorGoalsState {
  const state = parseGoalsState(raw);
  return { ...state, goals: state.goals.slice(0, LEGACY) };
}

const legacySpec = defineSyncedDocSpec<CalculatorGoalsState>({
  ...goalsDocSpec,
  parse: legacyParse,
  fromWire: (wire, local) =>
    legacyParse({ goals: wire, selectedId: local.selectedId }),
  merge: (base, local, remote) => {
    const merged = mergeGoals(base, local, remote);
    return merged !== "ask" && merged.goals.length > LEGACY ? "ask" : merged;
  },
});

/** Account "a" only, compare-and-swap on `baseRev`, the route's limit rule. */
function goalsServer() {
  let row: { goals: CalculatorGoal[]; rev: string } | null = null;
  let revN = 0;
  let account = "a";
  const everStored = new Set<string>();
  const store = (goals: CalculatorGoal[]) => {
    row = { goals, rev: `r${++revN}` };
    for (const goal of goals) everStored.add(goal.id);
  };
  const transport: SyncTransport = {
    async read() {
      return {
        status: "ok",
        wire: row?.goals ?? null,
        rev: row?.rev ?? null,
        account,
      };
    },
    async write(wire, baseRev, forAccount, attach) {
      if (forAccount !== account) return { status: "error", message: "403" };
      if ((row?.rev ?? null) !== baseRev) {
        return {
          status: "conflict",
          wire: row?.goals ?? null,
          rev: row?.rev ?? null,
        };
      }
      const sent = parseGoalsState({ goals: wire }).goals;
      if (sent.length > MAX_CALCULATOR_GOALS) {
        return { status: "error", message: "400" };
      }
      const limit =
        typeof attach?.goalLimit === "number" ? attach.goalLimit : LEGACY;
      const { goals, keptUnseen } = row
        ? goalsForClientWrite(sent, row.goals, limit)
        : { goals: sent, keptUnseen: false };
      store(goals);
      return keptUnseen
        ? { status: "conflict", wire: goals, rev: row!.rev }
        : { status: "written", rev: row!.rev };
    },
  };
  return {
    transport,
    everStored,
    ids: () => new Set((row?.goals ?? []).map((g) => g.id)),
    goals: () => row?.goals ?? [],
    /** The account is deleted; the next sign-in gets a new one. */
    replaceAccount(next: string) {
      row = null;
      account = next;
    },
    /** Another device writes directly. */
    put: (goals: CalculatorGoal[]) => store(goals),
  };
}

type Actor = {
  name: string;
  doc: SyncedDoc<CalculatorGoalsState>;
  cap: number;
};

async function run(seed: number): Promise<void> {
  const rng = prng(seed);
  const log: string[] = [];
  const fail = (message: string): never =>
    assert.fail(
      `seed ${seed}: ${message}\n  actions:\n    ${log.join("\n    ")}`,
    );

  let idN = 0;
  const newGoal = (owner: string) =>
    createCharacterGoal("Hutao", { id: `${owner}${++idN}` });
  /** Goals some actor meant to delete. Losing any other is a bug. */
  const deleted = new Set<string>();
  /** Levels uploads gave goals. */
  const uploaded = new Map<string, number>();
  /** Starring in an old tab may undo a level (known gap above). */
  const oldStarred = new Set<string>();

  const server = goalsServer();
  // Start near either limit so both boundaries get crossed.
  const startCount = rng.pick([LEGACY - 2, LEGACY + 1, LEGACY + 8, 96, 99]);
  server.put(Array.from({ length: startCount }, () => newGoal("s")));
  log.push(`start ${startCount} goals`);

  const browser = memorySlotStorage();
  const current: Actor = {
    name: "current",
    doc: createSyncedDoc(goalsDocSpec, {
      storage: browser,
      transport: withGoalLimit(server.transport),
    }),
    cap: MAX_CALCULATOR_GOALS,
  };
  const old: Actor = {
    name: "old",
    doc: createSyncedDoc(legacySpec, {
      storage: memorySlotStorage(),
      transport: server.transport,
    }),
    cap: LEGACY,
  };
  const actors = [current, old];
  current.doc.setAccount("a");
  old.doc.setAccount("a");
  for (const actor of actors) await actor.doc.idle();

  const view = (actor: Actor) => get(actor.doc.view);
  const save = async (actor: Actor, next: CalculatorGoalsState) => {
    await actor.doc.commit(next);
    await actor.doc.idle();
  };

  for (let step = 0; step < STEPS; step++) {
    const actor = rng.pick(actors);
    const v = view(actor);
    // A signed-out tab mostly adds: that is what reaches the cloud question.
    const roll = v.account === null && rng.chance(0.6) ? 0 : rng.int(112);
    const where = `${actor.name}(${v.account ?? "guest"})`;

    if (roll < 22) {
      if (v.data.goals.length >= actor.cap) continue;
      const goal = newGoal(actor.name[0]);
      log.push(`${where} add ${goal.id}`);
      await save(actor, appendGoal(v.data, goal));
    } else if (roll < 40) {
      const goal = v.data.goals.length ? rng.pick(v.data.goals) : null;
      if (!goal) continue;
      deleted.add(goal.id);
      log.push(`${where} remove ${goal.id}`);
      await save(actor, removeGoal(v.data, goal.id));
    } else if (roll < 52) {
      const goal = v.data.goals.length ? rng.pick(v.data.goals) : null;
      if (!goal) continue;
      log.push(`${where} star ${goal.id}`);
      if (actor === old) oldStarred.add(goal.id);
      await save(actor, replaceGoal(v.data, toggleGoalStarred(goal)));
    } else if (roll < 62) {
      log.push(`${where} save unchanged`);
      await save(actor, v.data);
    } else if (roll < 72) {
      if (v.account === null) continue;
      log.push(`${where} refresh`);
      await actor.doc.refresh();
      await actor.doc.idle();
    } else if (roll < 80) {
      if (actor !== current) continue;
      const next = v.account === null ? "a" : null;
      log.push(`current sign ${next === null ? "out" : "in"}`);
      current.doc.setAccount(next);
      await current.doc.idle();
    } else if (roll < 88) {
      const goals = server.goals();
      if (rng.chance(0.5) && goals.length < MAX_CALCULATOR_GOALS) {
        const goal = newGoal("d");
        log.push(`device add ${goal.id}`);
        server.put([...goals, goal]);
      } else if (goals.length) {
        const goal = rng.pick(goals);
        deleted.add(goal.id);
        log.push(`device remove ${goal.id}`);
        server.put(goals.filter((g) => g.id !== goal.id));
      }
    } else if (roll < 94) {
      if (v.status !== "ask" || !v.remote) continue;
      const choice = rng.pick(["local", "remote"] as const);
      // The side not chosen is deliberately dropped.
      const keep = new Set(
        (choice === "local" ? v.data : v.remote).goals.map((g) => g.id),
      );
      for (const goal of [...v.data.goals, ...v.remote.goals]) {
        if (!keep.has(goal.id)) deleted.add(goal.id);
      }
      log.push(`${where} answer ${choice}`);
      uploaded.clear();
      await actor.doc.resolve(choice);
      await actor.doc.idle();
    } else if (roll >= 109) {
      // One audit save can append several goals to the same revision.
      const batch = Array.from({ length: 1 + rng.int(8) }, () =>
        newGoal("audit"),
      );
      log.push(`audit adds ${batch.length} goals up to the limit`);
      server.put([...server.goals(), ...batch].slice(0, MAX_CALCULATOR_GOALS));
    } else if (roll >= 100) {
      const goals = server.goals();
      const known = goals.length ? rng.pick(goals) : null;
      const kind = rng.pick(["add", "star", "remove"] as const);
      if (kind !== "add" && !known) continue;
      const id = kind === "add" ? `p${++idN}` : known!.id;
      const edit: GoalEdit =
        kind === "add"
          ? { edit: "add", id, kind: "character", item: "Hutao" }
          : kind === "star"
            ? { edit: "star", id, starred: !known!.starred }
            : { edit: "remove", id };
      const result = applyGoalEdit(parseGoalsState({ goals }), edit, {
        catalog,
        owned: [],
        weapons: [],
        suggested: null,
      });
      if (result.status !== "ok") continue;
      if (kind === "remove") deleted.add(id);
      log.push(`app ${kind} ${id}`);
      server.put(result.state.goals);
    } else {
      // Every goal here is for one character, so an upload raises them all.
      const goals = server.goals();
      if (!goals.length) continue;
      const level = 2 + step;
      log.push(`upload raises goals to ${level}`);
      for (const goal of goals) uploaded.set(goal.id, level);
      server.put(
        goals.map((g) =>
          g.kind === "character" ? { ...g, start: { ...g.start, level } } : g,
        ),
      );
    }
  }

  // ── Final round: signed in, every tab refreshes and saves twice ──────
  log.push("── final");
  current.doc.setAccount("a");
  for (const actor of actors) await actor.doc.idle();
  for (let round = 0; round < 2; round++) {
    for (const actor of actors) {
      await actor.doc.refresh();
      await actor.doc.idle();
      await save(actor, view(actor).data);
    }
  }

  const onServer = server.ids();
  for (const id of server.everStored) {
    if (!deleted.has(id) && !onServer.has(id)) {
      fail(`lost ${id}, which no one deleted (server has ${onServer.size})`);
    }
  }

  for (const goal of server.goals()) {
    // Deleted elsewhere, then edited here: it returns as this tab knew it.
    if (deleted.has(goal.id) || oldStarred.has(goal.id)) continue;
    const level = uploaded.get(goal.id) ?? 0;
    if (goal.start.level < level)
      fail(`${goal.id} went back to ${goal.start.level} from ${level}`);
  }

  // ── The account is deleted, then the person signs in as a new one ────
  /** What it showed, and any goals saved here while signed out. */
  const signedOut = browser.read(`lk:${goalsDocSpec.key}:guest`) as {
    data: CalculatorGoalsState;
  } | null;
  const heldBefore = [
    ...view(current).data.goals,
    ...(signedOut?.data.goals ?? []),
  ].map((g) => g.id);
  server.replaceAccount("b");
  if (await current.doc.releaseToGuest("a")) {
    current.doc.setAccount("b");
    await current.doc.idle();
    // Both copies together were over the cap: this browser keeps them behind
    // the "which copy?" question, and no account gets either until it is
    // answered. They only count if they are really in one of those copies.
    current.doc.setAccount(null);
    const guest = view(current);
    const asked = guest.status === "ask" && guest.remoteSource === "device";
    const kept = asked
      ? new Set([...guest.data.goals, ...guest.remote!.goals].map((g) => g.id))
      : server.ids();
    for (const id of heldBefore) {
      if (!kept.has(id)) fail(`lost ${id} when the account was deleted`);
    }
  }
  for (const actor of actors) actor.doc.dispose();
}

describe("goals across client versions and the guest slot", () => {
  const only = process.env.FUZZ_SEED;
  const seeds = only
    ? [Number(only)]
    : Array.from({ length: RUNS }, (_, i) => i + 1);
  it("keeps both guest drafts when a stale tab saves during a device question", () =>
    checkSeeds(guestDraft));
  it(`never loses a goal no one deleted (${seeds.length} runs)`, () =>
    checkSeeds(run));
  async function checkSeeds(scenario: (seed: number) => Promise<void>) {
    if (!process.env.FUZZ_COUNT) {
      for (const seed of seeds) await scenario(seed);
      return;
    }
    const failed: number[] = [];
    for (const seed of seeds)
      await scenario(seed).catch(() => failed.push(seed));
    console.log(
      `failing seeds: ${failed.length}/${seeds.length} [${failed.slice(0, 10)}]`,
    );
  }
});

async function guestDraft(seed: number) {
  const rng = prng(seed);
  const storage = memorySlotStorage();
  const { transport } = goalsServer();
  const open = () => {
    const tab = createSyncedDoc(goalsDocSpec, { storage, transport });
    tab.setAccount(null);
    return tab;
  };
  const a = open();
  const goal = (id: string) => ({ id, kind: "character", name_id: "Furina" });
  const base = parseGoalsState({
    goals: Array.from({ length: MAX_CALCULATOR_GOALS - 1 }, (_, i) =>
      goal(String(i)),
    ),
  });
  await a.commit(base);
  const b = open();
  const add = (id: string) =>
    parseGoalsState({ goals: [...base.goals, goal(id)] });
  const first = add("alpha");
  await a.commit(first, { basedOn: base });
  await b.commit(add("bravo"), { basedOn: base });
  assert.equal(get(b.view).status, "ask");

  // A has not received the storage event for B's question.
  const basedOn = rng.pick([base, first]);
  const index = rng.int(basedOn.goals.length);
  const draft = {
    ...basedOn,
    goals: basedOn.goals.map((g, i) =>
      i === index ? { ...g, starred: true as const } : g,
    ),
  };
  await a.commit(draft, { basedOn });
  const reload = open();
  const view = get(reload.view);
  assert.equal(view.status, "ask", "seed " + seed);
  const both = [...view.data.goals, ...view.remote!.goals];
  assert.ok(both.some((g) => g.id === "alpha"));
  assert.ok(both.some((g) => g.id === "bravo"));
  assert.ok(both.some((g) => g.id === draft.goals[index].id && g.starred));
  await reload.commit(view.data, { basedOn: view.data });
  assert.deepEqual(get(reload.view).remote, view.remote);
  // Free one space. The two drafts now fit without choosing a side.
  const remove = base.goals.find((g) => g.id !== draft.goals[index].id)!;
  await reload.commit(
    { ...view.data, goals: view.data.goals.filter((g) => g.id !== remove.id) },
    { basedOn: view.data },
  );
  const saved = get(reload.view);
  assert.equal(saved.remote, null);
  assert.ok(saved.data.goals.some((g) => g.id === "alpha"));
  assert.ok(saved.data.goals.some((g) => g.id === "bravo"));
  assert.ok(
    saved.data.goals.some((g) => g.id === draft.goals[index].id && g.starred),
  );
  for (const tab of [a, b, reload]) tab.dispose();
}
