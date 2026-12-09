/**
 * A tab from before the goal cap was raised (64 goals) saving against a
 * server that stores up to 100. The server keeps goals the tab never saw
 * and answers such a write with its 409 body (`writeGoalsFromClient`,
 * `accountDocWriteResponse`), so the tab merges what was stored.
 *
 * Run: pnpm exec tsx --test src/lib/sync/goals-legacy-client.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { get } from "svelte/store";
import {
  createCharacterGoal,
  goalsForClientWrite,
  LEGACY_MAX_CALCULATOR_GOALS,
  parseGoalsState,
  replaceGoal,
  removeGoal,
} from "../planner/calculator-goals.ts";
import type {
  CalculatorGoal,
  CalculatorGoalsState,
} from "../types/calculator-goals.ts";
import { goalsDocSpec, mergeGoals } from "./goals-doc.ts";
import { memorySlotStorage } from "./storage.ts";
import { createSyncedDoc, defineSyncedDocSpec } from "./synced-doc.ts";
import type { SyncTransport } from "./transport.ts";

const LEGACY = LEGACY_MAX_CALCULATOR_GOALS;

/** The goals spec as the old client parsed it: only the first 64 goals. */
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

/** The route's rule for a write without `goalLimit`. */
function legacyServer(initial: CalculatorGoal[]) {
  let goals = initial;
  let revN = 1;
  const rev = () => `2026-01-01T00:00:${String(revN).padStart(2, "0")}Z`;
  const transport: SyncTransport = {
    async read() {
      return { status: "ok", wire: goals, rev: rev(), account: "a" };
    },
    async write(wire, baseRev, _account, attach) {
      assert.equal(attach?.goalLimit, undefined, "old clients send no limit");
      if (baseRev !== rev()) {
        return { status: "conflict", wire: goals, rev: rev() };
      }
      const sent = parseGoalsState({ goals: wire }).goals;
      const result = goalsForClientWrite(sent, goals, LEGACY);
      goals = result.goals;
      revN += 1;
      return result.keptUnseen
        ? { status: "conflict", wire: goals, rev: rev() }
        : { status: "written", rev: rev() };
    },
    async remove() {
      return { status: "removed" };
    },
  };
  return { transport, ids: () => goals.map((g) => g.id) };
}

const goal = (i: number) => createCharacterGoal("Hutao", { id: `g${i}` });

describe("an old 64-goal tab saving over more stored goals", () => {
  it("keeps the goals it never saw across two saves in a row", async () => {
    const stored = Array.from({ length: LEGACY + 1 }, (_, i) => goal(i));
    const server = legacyServer(stored);
    const synced = createSyncedDoc(legacySpec, {
      storage: memorySlotStorage(),
      transport: server.transport,
    });
    synced.setAccount("a");
    await synced.idle();
    const view = () => get(synced.view);
    assert.equal(view().data.goals.length, LEGACY);

    // First save: remove one goal the tab can see.
    await synced.commit(removeGoal(view().data, "g0"));
    await synced.idle();
    assert.ok(server.ids().includes(`g${LEGACY}`));
    assert.ok(!server.ids().includes("g0"));
    // The tab now holds what the server stored.
    assert.equal(view().status, "synced");
    assert.ok(view().data.goals.some((g) => g.id === `g${LEGACY}`));

    // Second save: edit another goal. The kept goal is not deleted.
    const edited = { ...goal(5), starred: true as const };
    await synced.commit(replaceGoal(view().data, edited));
    await synced.idle();
    assert.ok(server.ids().includes(`g${LEGACY}`));
    assert.equal(server.ids().length, LEGACY);
    synced.dispose();
  });

  it("keeps every goal past 64 when 100 are stored", async () => {
    const stored = Array.from({ length: 100 }, (_, i) => goal(i));
    const server = legacyServer(stored);
    const synced = createSyncedDoc(legacySpec, {
      storage: memorySlotStorage(),
      transport: server.transport,
    });
    synced.setAccount("a");
    await synced.idle();
    const view = () => get(synced.view);

    await synced.commit(removeGoal(view().data, "g0"));
    await synced.idle();
    await synced.commit(removeGoal(view().data, "g1"));
    await synced.idle();
    assert.deepEqual(
      server.ids(),
      stored.slice(2).map((g) => g.id),
    );
    synced.dispose();
  });
});
