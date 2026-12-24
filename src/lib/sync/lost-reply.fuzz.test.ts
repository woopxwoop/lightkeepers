/**
 * Saves whose reply is lost: the server stored them, but the request timed
 * out, so the tab believes they failed.
 *
 * Rule: with one tab and no other device, the server ends with exactly the
 * list the player last saved. A goal removed after such a save must not come
 * back, and an edit undone after one must stay undone.
 *
 * One tab, the real goals spec and engine, random adds, removes, level edits,
 * undos, refreshes, lost replies and refused requests. The expected result is
 * simply the last saved list.
 *
 * Replay: `FUZZ_SEED=<seed> pnpm exec tsx --test src/lib/sync/lost-reply.fuzz.test.ts`.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { get } from "svelte/store";
import {
  appendGoal,
  createCharacterGoal,
  parseGoalsState,
  removeGoal,
  replaceGoal,
} from "../planner/calculator-goals.ts";
import { prng } from "../testing/prng.ts";
import type { CalculatorGoalsState } from "../types/calculator-goals.ts";
import { goalsDocSpec } from "./goals-doc.ts";
import { memorySlotStorage } from "./storage.ts";
import { createSyncedDoc } from "./synced-doc.ts";
import type { SyncTransport } from "./transport.ts";

const RUNS = Number(process.env.FUZZ_RUNS ?? 400);

function setup() {
  let row: { goals: unknown; rev: string } | null = null;
  let revN = 0;
  const net = { mode: "ok" as "ok" | "lost" | "refused", failReads: false };
  const lost = { status: "error", message: "timeout" } as const;
  const transport: SyncTransport = {
    async read() {
      if (net.failReads) return lost;
      return {
        status: "ok",
        wire: row?.goals ?? null,
        rev: row?.rev ?? null,
        account: "a",
      };
    },
    async write(wire, baseRev) {
      if (net.mode === "refused") return lost;
      if ((row?.rev ?? null) !== baseRev) {
        if (net.mode === "lost") return lost;
        return {
          status: "conflict",
          wire: row?.goals ?? null,
          rev: row?.rev ?? null,
        };
      }
      row = { goals: structuredClone(wire), rev: `r${++revN}` };
      return net.mode === "lost" ? lost : { status: "written", rev: row.rev };
    },
  };
  const doc = createSyncedDoc(goalsDocSpec, {
    storage: memorySlotStorage(),
    transport,
  });
  doc.setAccount("a");
  return {
    doc,
    net,
    stored: () => parseGoalsState({ goals: row?.goals }).goals,
    shown: () => get(doc.view).data,
  };
}

const goal = (id: string, level = 1) => {
  const made = createCharacterGoal("Hutao", { id });
  return { ...made, start: { ...made.start, level } };
};

async function run(seed: number): Promise<void> {
  const rng = prng(seed);
  const { doc, net, stored, shown } = setup();
  await doc.idle();
  const log: string[] = [];
  let saved: CalculatorGoalsState = shown();
  let previous = saved;
  const save = async (next: CalculatorGoalsState) => {
    previous = saved;
    saved = next;
    await doc.commit(next);
    await doc.idle();
  };
  for (let step = 0; step < 14; step++) {
    const roll = rng.int(100);
    const goals = shown().goals;
    const picked = goals.length > 0 ? goals[rng.int(goals.length)] : null;
    if (roll < 25) {
      net.mode = (["ok", "lost", "refused"] as const)[rng.int(3)];
      net.failReads = rng.int(4) === 0;
      log.push(`network ${net.mode}${net.failReads ? ", reads fail" : ""}`);
    } else if (roll < 45) {
      log.push(`add g${step}`);
      await save(appendGoal(shown(), goal(`g${step}`)));
    } else if (roll < 60 && picked) {
      log.push(`remove ${picked.id}`);
      await save(removeGoal(shown(), picked.id));
    } else if (roll < 75 && picked) {
      log.push(`level ${picked.id} to ${step + 2}`);
      await save(replaceGoal(shown(), goal(picked.id, step + 2)));
    } else if (roll < 88) {
      log.push("undo");
      await save(previous);
    } else {
      log.push("refresh");
      await doc.refresh();
    }
  }
  net.mode = "ok";
  net.failReads = false;
  await doc.commit(shown());
  await doc.idle();
  assert.deepEqual(
    stored(),
    parseGoalsState(saved).goals,
    `seed ${seed}\n  ${log.join("\n  ")}`,
  );
  doc.dispose();
}

describe("a save whose reply was lost", () => {
  it("does not bring back a goal removed after it", async () => {
    const { doc, net, stored, shown } = setup();
    await doc.idle();
    await doc.commit(appendGoal(shown(), goal("keep")));
    net.mode = "lost";
    await doc.commit(appendGoal(shown(), goal("mistake")));
    net.mode = "ok";
    await doc.commit(removeGoal(shown(), "mistake"));
    assert.deepEqual(
      stored().map((g) => g.id),
      ["keep"],
    );
  });

  const only = process.env.FUZZ_SEED;
  const seeds = only
    ? [Number(only)]
    : Array.from({ length: RUNS }, (_, i) => i + 1);
  it(`stores exactly the last saved list (${seeds.length} runs)`, async () => {
    if (!process.env.FUZZ_COUNT) {
      for (const seed of seeds) await run(seed);
      return;
    }
    const failed: number[] = [];
    for (const seed of seeds) await run(seed).catch(() => failed.push(seed));
    console.log(`failing seeds: ${failed.length}/${seeds.length}`);
  });
});
