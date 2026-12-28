import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { it } from "node:test";
import { compileModule } from "svelte/compiler";
import {
  createCharacterGoal,
  createWeaponGoal,
  emptyGoalsState,
  parseGoalsState,
} from "../planner/calculator-goals.ts";
import type { CalculatorGoalsState } from "../types/calculator-goals.ts";
import type { CharacterIndex } from "../types/investment.ts";
import type { UpgradeCostsCatalog } from "../types/upgrade-costs.ts";
import type { GoalEditorOptions } from "./goal-editor.svelte.ts";
import type { GoalsDraft } from "./goals-draft.svelte.ts";

/** Summary requests waiting for an answer, oldest first. */
const asked: { key: string; answer: (summary: unknown) => void }[] = [];
Object.assign(globalThis, {
  goalEditorSummary: (key: string) =>
    new Promise((answer) => asked.push({ key, answer })),
});

// The editor is a Svelte module, so compile it; its loaders are stand-ins.
const stubs: Record<string, string> = {
  "#lib/app/character-summary.js":
    "export const loadCharacterSummary = globalThis.goalEditorSummary;",
  "#lib/app/roster-inventory.js":
    "export const getRosterWeaponsCached = () => null; export const loadRosterWeapons = async () => [];",
  "#lib/stores/roster.js":
    "export const charactersOwned = { subscribe(run) { run([]); return () => {}; } };",
};
registerHooks({
  resolve: (specifier, context, next) =>
    specifier in stubs
      ? { url: `data:text/javascript,${stubs[specifier]}`, shortCircuit: true }
      : next(specifier, context),
  load: (url, context, next) => {
    if (!url.includes("goal-editor.svelte.")) return next(url, context);
    const js = stripTypeScriptTypes(readFileSync(new URL(url), "utf8"));
    const { code } = compileModule(js, { generate: "server" }).js;
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { GoalEditor } = await import("./goal-editor.svelte.ts");

const promotes = [20, 40, 50, 60, 70, 80, 90].map((unlockMaxLevel, i) => ({
  promoteLevel: i,
  mora: 0,
  unlockMaxLevel,
  items: [],
}));
const catalog = {
  characters: [
    { name_id: "Hutao", name: "Hu Tao", element: "Pyro", promotes },
    { name_id: "Furina", name: "Furina", element: "Hydro", promotes },
  ],
  weapons: [{ id: 1, name: "Deathmatch", rankLevel: 4, promotes }],
} as unknown as UpgradeCostsCatalog;

const summary = {
  upToDate: true,
  level_importance: { mean_pct_drop: 30, tier: "high", teams: 3 },
} as unknown as CharacterIndex;

function setup(
  options?: GoalEditorOptions,
  state: CalculatorGoalsState = emptyGoalsState(),
) {
  asked.length = 0;
  const draft = { state, pendingRemoveIds: new Set() } as unknown as GoalsDraft;
  const editor = new GoalEditor(draft, options);
  editor.catalog = catalog;
  return { draft, editor };
}
const two = () =>
  parseGoalsState({
    goals: [
      createCharacterGoal("Hutao", { id: "a" }),
      createWeaponGoal(1, { id: "b" }),
    ],
    selectedId: "a",
  });
const settle = () => new Promise((done) => setTimeout(done));
const target = (draft: GoalsDraft, i = 0) => draft.state.goals[i]?.target.level;

it("a picked character is added, shown and filled from Builds", async () => {
  const { draft, editor } = setup();
  editor.beginPick("character");
  editor.pickQuery = "hu";
  editor.choosePick("Hutao");
  const [goal] = draft.state.goals;
  assert.ok(goal);
  assert.equal(goal.starred, undefined);
  assert.equal(editor.configuringGoal?.id, goal.id);
  assert.deepEqual([editor.picking, editor.pickQuery], [null, ""]);
  assert.equal(target(draft), 70);

  assert.equal(asked[0]?.key, "HuTao");
  asked[0]?.answer(summary);
  await settle();
  assert.equal(target(draft), 90);
});

it("an answer from Builds never overwrites a newer change", async () => {
  const { draft, editor } = setup();
  editor.addCharacter("Hutao");
  editor.toggleStar(draft.state.goals[0]!.id);
  asked[0]?.answer(summary);
  await settle();
  assert.equal(target(draft), 70);
  assert.equal(draft.state.goals[0]?.starred, true);
});

it("only the newest of two answers from Builds is used", async () => {
  const { draft, editor } = setup({}, two());
  void editor.autofill("Hutao", "a");
  void editor.autofill("Hutao", "a");
  asked[0]?.answer(summary);
  await settle();
  assert.equal(target(draft), 70);
  asked[1]?.answer(summary);
  await settle();
  assert.equal(target(draft), 90);
});

it("the itinerary's new goals start starred", () => {
  const { draft, editor } = setup({ starNew: true });
  editor.beginPick("weapon");
  editor.choosePick("1");
  editor.addCharacter("Furina");
  assert.deepEqual(
    draft.state.goals.map((goal) => [goal.kind, goal.starred]),
    [
      ["weapon", true],
      ["character", true],
    ],
  );
});

it("star all and star none reach every goal, whatever it was", () => {
  const { draft, editor } = setup({}, two());
  const stars = () => draft.state.goals.map((goal) => !!goal.starred);
  editor.toggleStar("a");
  editor.starAll();
  assert.deepEqual(stars(), [true, true]);
  editor.toggleStar("a");
  editor.starNone();
  assert.deepEqual(stars(), [false, false]);
});

it("a goal that can't be added says why, until the next pick", () => {
  const { draft, editor } = setup();
  editor.addWeapon(404);
  assert.match(editor.addError, /isn't in the planner catalog/);
  assert.equal(draft.state.goals.length, 0);
  assert.equal(editor.configuringGoal?.id, undefined);
  editor.beginPick("weapon");
  assert.equal(editor.addError, "");
});

it("configuring selects the goal only where asked to", () => {
  for (const selectConfigured of [true, false]) {
    const { draft, editor } = setup({ selectConfigured }, two());
    editor.beginPick("weapon");
    editor.openConfigure("b");
    assert.equal(editor.configuringGoal?.id, "b");
    assert.equal(editor.picking, null);
    assert.equal(draft.state.selectedId, selectConfigured ? "b" : "a");
    editor.beginPick("weapon");
    assert.equal(editor.configuringGoal?.id, undefined);
  }
});

it("a remove is staged, closes its dialog, and can be taken back", () => {
  const { draft, editor } = setup({}, two());
  editor.openConfigure("a");
  editor.toggleRemove("b");
  assert.equal(editor.configuringGoal?.id, "a");
  editor.toggleRemove("a");
  assert.equal(editor.configuringGoal?.id, undefined);
  assert.deepEqual([...draft.pendingRemoveIds], ["b", "a"]);
  assert.equal(draft.state.goals.length, 2);

  editor.openConfigure("a");
  assert.equal(editor.configuringGoal?.id, undefined);
  editor.toggleRemove("a");
  editor.openConfigure("a");
  assert.equal(editor.configuringGoal?.id, "a");
});

it("nothing is added before the catalog loads", () => {
  const { draft, editor } = setup();
  editor.catalog = null;
  editor.beginPick("character");
  editor.choosePick("Hutao");
  assert.equal(draft.state.goals.length, 0);
  assert.equal(editor.picking, "character");
});
