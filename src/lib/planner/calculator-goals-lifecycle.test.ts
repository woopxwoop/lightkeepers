/**
 * Pure goal-editor helpers (pending removes, unsaved check).
 *
 * Run: pnpm exec tsx --test src/lib/calculator-goals-lifecycle.test.ts
 */
import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import type { CharacterIndex } from "../types/investment.ts";
import type { UpgradeCostsCatalog } from "../types/upgrade-costs.ts";
import {
  createCharacterGoal,
  emptyGoalsState,
  parseGoalsState,
} from "./calculator-goals.ts";
import type { LoadSummary } from "./planner-goal-edits.ts";
import { captureGoals } from "./calculator-goals-snapshot.ts";
import {
  autofillCharacterGoalState,
  goalsHaveUnsavedChanges,
  goalsListDiffersFromSnapshot,
  goalsWithoutPendingRemoves,
} from "./calculator-goals-lifecycle.ts";

describe("calculator goals lifecycle", () => {
  it("strips pending removes before save", () => {
    const state = parseGoalsState({
      goals: [
        createCharacterGoal("Hutao", { id: "a" }),
        createCharacterGoal("Xingqiu", { id: "b" }),
      ],
      selectedId: "a",
    });
    const next = goalsWithoutPendingRemoves(state, new Set(["b"]));
    assert.deepEqual(
      next.goals.map((g) => g.id),
      ["a"],
    );
    assert.equal(next.selectedId, "a");
  });

  it("treats selectedId-only edits as clean", () => {
    const base = emptyGoalsState();
    const withGoal = {
      ...base,
      goals: [createCharacterGoal("Hutao", { id: "a" })],
      selectedId: "a",
    };
    const saved = captureGoals(withGoal).json;
    const reselected = { ...withGoal, selectedId: null };
    assert.equal(goalsListDiffersFromSnapshot(reselected, saved), false);
    assert.equal(
      goalsHaveUnsavedChanges({
        hydrated: true,
        state: reselected,
        savedSnapshot: saved,
        pendingRemoveIds: new Set(),
      }),
      false,
    );
    assert.equal(
      goalsHaveUnsavedChanges({
        hydrated: true,
        state: withGoal,
        savedSnapshot: saved,
        pendingRemoveIds: new Set(["a"]),
      }),
      true,
    );
  });
});

describe("autofillCharacterGoalState", () => {
  const promotes = [20, 40, 50, 60, 70, 80, 90].map((unlockMaxLevel, i) => ({
    promoteLevel: i,
    mora: 0,
    unlockMaxLevel,
    items: [],
  }));
  const catalog = {
    characters: [{ name_id: "Hutao", name: "Hu Tao", promotes }],
    weapons: [],
  } as unknown as UpgradeCostsCatalog;
  const state = parseGoalsState({
    goals: [
      createCharacterGoal("Hutao", { id: "a" }),
      createCharacterGoal("Xingqiu", { id: "b" }),
    ],
    selectedId: "a",
  });
  const summary = {
    upToDate: true,
    level_importance: { mean_pct_drop: 30, tier: "high", teams: 3 },
  } as unknown as CharacterIndex;
  const fill = (loadSummary: LoadSummary, goalId = "a") =>
    autofillCharacterGoalState({
      state,
      catalog,
      nameId: "Hutao",
      goalId,
      loadSummary,
    });

  it("asks for the character's summary and changes only that goal", async () => {
    const asked: string[] = [];
    const next = await fill(async (key) => {
      asked.push(key);
      return summary;
    });
    assert.deepEqual(asked, ["HuTao"]);
    const [filled] = next?.goals ?? [];
    assert.ok(filled?.kind === "character" && next);
    assert.equal(state.goals[0]?.target.level, 70);
    assert.equal(filled.target.level, 90);
    assert.deepEqual(next.goals[1], state.goals[1]);
  });

  it("changes nothing for an old summary, a failed load or another goal", async () => {
    mock.method(console, "debug", () => {});
    assert.equal(
      await fill(async () => ({ ...summary, upToDate: false })),
      null,
    );
    assert.equal(await fill(() => Promise.reject(new Error("offline"))), null);
    assert.equal(await fill(async () => summary, "b"), null);
    assert.equal(await fill(async () => summary, "gone"), null);
  });
});
