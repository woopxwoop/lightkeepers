/**
 * Adding, starring, configuring and removing planner goals, shared by the
 * Planner page and the farming itinerary. It edits a `GoalsDraft`; nothing is
 * stored until that draft is saved. `GoalEditorModals.svelte` shows its two
 * dialogs.
 *
 * Construct during component initialization.
 */

import { fromStore } from "svelte/store";
import { loadWornSummary } from "#lib/app/worn-summary.js";
import type { GoalsDraft } from "#lib/app/goals-draft.svelte.js";
import {
  getRosterWeaponsCached,
  loadRosterWeapons,
} from "#lib/app/roster-inventory.js";
import {
  findGoal,
  moveGoal,
  replaceGoal,
  toggleGoalStarred,
} from "#lib/planner/calculator-goals.js";
import { autofillCharacterGoalState } from "#lib/planner/calculator-goals-lifecycle.js";
import {
  appendCatalogCharacterGoal,
  appendCatalogWeaponGoal,
  pickModalCharacter,
  plannerCharacterOptions,
  plannerWeaponOptions,
  type AppendPlannerGoalResult,
} from "#lib/planner/planner-goal-edits.js";
import { charactersOwned } from "#lib/stores/roster.js";
import type { CalculatorGoal } from "#lib/types/calculator-goals.js";
import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";
import { ownedNameIds } from "#lib/utils.js";

export type GoalEditorOptions = {
  /** New goals start starred. */
  starNew?: boolean;
  /** Configuring a goal also selects it. */
  selectConfigured?: boolean;
};

export class GoalEditor {
  readonly draft: GoalsDraft;
  /** Set once loaded; goals can't be added before that. */
  catalog = $state<UpgradeCostsCatalog | null>(null);
  /** What the pick dialog is choosing, or null when it's closed. */
  picking = $state<"character" | "weapon" | null>(null);
  pickQuery = $state("");
  /** Character pick lists put roster-owned names first. */
  sortOwnedFirst = $state(true);
  configuringId = $state<string | null>(null);
  addError = $state("");

  #options: GoalEditorOptions;
  #autofillSeq = 0;
  #roster = fromStore(charactersOwned);

  ownedIds = $derived(ownedNameIds(this.roster));
  characterOptions = $derived(
    plannerCharacterOptions(this.catalog, this.ownedIds, this.sortOwnedFirst),
  );
  weaponOptions = $derived(plannerWeaponOptions(this.catalog));

  constructor(draft: GoalsDraft, options: GoalEditorOptions = {}) {
    this.draft = draft;
    this.#options = options;
  }

  get roster() {
    return this.#roster.current;
  }

  /** The goal in the configure dialog, or null when it's closed. */
  get configuringGoal(): CalculatorGoal | null {
    return this.configuringId
      ? (findGoal(this.draft.state, this.configuringId) ?? null)
      : null;
  }

  portraitFor = (nameId: string) =>
    pickModalCharacter(nameId, this.catalog, this.roster);

  // ── Goals ─────────────────────────────────────────────────────────────────

  change = (goal: CalculatorGoal) => {
    this.draft.state = replaceGoal(this.draft.state, goal);
  };

  toggleStar = (id: string) => {
    const current = findGoal(this.draft.state, id);
    if (current) this.change(toggleGoalStarred(current));
  };

  starAll = () => this.#starEvery(true);
  starNone = () => this.#starEvery(false);

  #starEvery(starred: boolean) {
    this.draft.state = {
      ...this.draft.state,
      goals: this.draft.state.goals.map((goal) =>
        !!goal.starred === starred ? goal : toggleGoalStarred(goal),
      ),
    };
  }

  reorder = (from: number, to: number) => {
    this.draft.state = moveGoal(this.draft.state, from, to);
  };

  select = (id: string) => {
    if (this.draft.state.selectedId === id) return;
    this.cancelPick();
    this.draft.state = { ...this.draft.state, selectedId: id };
  };

  /** Stage a remove for the next save, or take it back. */
  toggleRemove = (id: string) => {
    if (this.configuringId === id) this.closeConfigure();
    this.addError = "";
    const next = new Set(this.draft.pendingRemoveIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.draft.pendingRemoveIds = next;
  };

  // ── Configure dialog ──────────────────────────────────────────────────────

  openConfigure = (id: string) => {
    if (this.draft.pendingRemoveIds.has(id)) return;
    this.cancelPick();
    if (this.#options.selectConfigured) this.select(id);
    this.configuringId = id;
  };

  closeConfigure = () => {
    this.configuringId = null;
  };

  /** Fill the goal's target from Builds, unless the goals change meanwhile. */
  autofill = async (nameId: string, goalId: string) => {
    if (!this.catalog) return;
    const seq = ++this.#autofillSeq;
    // Edits assign a new state object, so identity means the draft moved.
    const base = this.draft.state;
    const next = await autofillCharacterGoalState({
      state: base,
      catalog: this.catalog,
      nameId,
      goalId,
      loadSummary: (key) => loadWornSummary(key, nameId, this.roster),
    });
    if (seq !== this.#autofillSeq || !next || this.draft.state !== base) return;
    this.draft.state = next;
  };

  // ── Pick dialog ───────────────────────────────────────────────────────────

  beginPick = (kind: "character" | "weapon") => {
    this.addError = "";
    this.closeConfigure();
    this.picking = kind;
    this.pickQuery = "";
    void loadRosterWeapons().catch(() => {});
  };

  cancelPick = () => {
    this.picking = null;
    this.pickQuery = "";
  };

  choosePick = (value: string) => {
    if (this.picking === "character") this.addCharacter(value);
    else if (this.picking === "weapon") this.addWeapon(Number(value));
  };

  addCharacter = (nameId: string) => {
    if (!this.catalog) return;
    const goal = this.#added(
      appendCatalogCharacterGoal(
        this.draft.state,
        this.catalog,
        nameId,
        this.#newGoal(),
      ),
    );
    if (goal?.kind === "character") void this.autofill(goal.name_id, goal.id);
  };

  addWeapon = (weaponId: number) => {
    if (!this.catalog) return;
    this.#added(
      appendCatalogWeaponGoal(
        this.draft.state,
        this.catalog,
        weaponId,
        this.#newGoal(),
      ),
    );
  };

  #newGoal() {
    return {
      owned: this.roster,
      weapons: getRosterWeaponsCached(),
      starred: this.#options.starNew,
    };
  }

  /** Show the new goal in the configure dialog, or say why there is none. */
  #added(result: AppendPlannerGoalResult): CalculatorGoal | null {
    this.cancelPick();
    if (!result.ok) {
      this.addError = result.error;
      return null;
    }
    this.addError = "";
    this.draft.state = result.state;
    this.configuringId = result.goal.id;
    return result.goal;
  }
}
