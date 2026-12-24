<script lang="ts">
  import { browser } from "$app/env";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import { loadUpgradeCosts } from "#lib/app/upgrade-costs.js";
  import { loadRosterWeapons } from "#lib/app/roster-inventory.js";
  import { findGoal, starredGoals } from "#lib/planner/calculator-goals.js";
  import { resolveCatalogCharacterId } from "#lib/planner/planner-goal-edits.js";
  import { GoalEditor } from "#lib/app/goal-editor.svelte.js";
  import {
    countChangedGoals,
    parseSavedGoalsJson,
  } from "#lib/planner/planner-draft-changes.js";
  import {
    scopedGoalCosts,
    type CostScope,
  } from "#lib/planner/planner-cost-view.js";
  import { useGoalsDraft } from "#lib/app/goals-draft.svelte.js";
  import { isSaved } from "#lib/sync/synced-doc.js";
  import { addressUrl, nextSearchPath } from "#lib/query-state.js";
  import type { AggregatedUpgradeCosts } from "#lib/types/calculator-goals.js";
  import GoalEditorModals from "#lib/ui/components/GoalEditorModals.svelte";
  import PlannerSaveBar from "./PlannerSaveBar.svelte";
  import PlannerGoalsPanel from "./PlannerGoalsPanel.svelte";
  import PlannerResultsPanel from "./PlannerResultsPanel.svelte";

  let loadError = $state<string | null>(null);
  let loading = $state(true);
  /** The editable goals: follows storage, merges on Save (`goals-draft`). */
  const goals = useGoalsDraft();
  const editor = new GoalEditor(goals, { selectConfigured: true });
  let catalog = $derived(editor.catalog);
  let showSaved = $state(false);
  let savedGeneration = 0;
  /** Character name_id from `?add=` — consumed after catalog + goals hydrate. */
  let pendingPlannerAdd = $state<string | null>(null);
  let costScope = $state<CostScope>("selected");
  /** Dirty ignores selectedId — picking a row shouldn't demand Save. */
  let hasUnsavedChanges = $derived(goals.unsaved);
  /** Why the last read or send failed. */
  let saveError = $derived(goals.error ?? "");
  let savedVisible = $derived(showSaved && !hasUnsavedChanges);
  let parsedSavedSnapshot = $derived(parseSavedGoalsJson(goals.savedJson));
  let changedCount = $derived(
    countChangedGoals({
      state: goals.state,
      savedJson: goals.savedJson,
      saved: parsedSavedSnapshot,
      pendingRemoveIds: goals.pendingRemoveIds,
    }),
  );

  $effect(() => {
    if (!browser) return;
    let cancelled = false;
    loading = true;
    loadError = null;
    void loadRosterWeapons().catch(() => {});
    loadUpgradeCosts()
      .then((data) => {
        if (cancelled) return;
        editor.catalog = data;
      })
      .catch((err) => {
        if (cancelled) return;
        loadError = err instanceof Error ? err.message : String(err);
      })
      .finally(() => {
        if (!cancelled) loading = false;
      });
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    if (!browser) return;
    const url = addressUrl(page);
    const nameId = url.searchParams.get("add")?.trim();
    if (!nameId) return;
    const next = nextSearchPath(url, { add: null });
    if (next) goto(next, { shallow: true, replace: true, state: page.state });
    pendingPlannerAdd = nameId;
  });

  $effect(() => {
    const nameId = pendingPlannerAdd;
    if (!nameId) return;
    if (loadError) {
      pendingPlannerAdd = null;
      editor.addError = "Couldn't load planner data.";
      return;
    }
    if (!catalog || !goals.hydrated) return;
    pendingPlannerAdd = null;
    addOrSelectCharacter(nameId);
  });

  function flashSaved() {
    const generation = ++savedGeneration;
    showSaved = true;
    setTimeout(() => {
      if (generation === savedGeneration) showSaved = false;
    }, 2000);
  }

  async function saveGoals() {
    const result = await goals.save();
    // A guest save storage refused is not saved; `goals.error` explains.
    if (isSaved(result)) flashSaved();
  }

  let selectedGoal = $derived(findGoal(goals.state, goals.state.selectedId));

  /** From `?add=`: configure the character's goal, adding it when there is none. */
  function addOrSelectCharacter(nameId: string) {
    if (!catalog) return;
    const resolved = resolveCatalogCharacterId(catalog, nameId) ?? nameId;
    const existing = goals.state.goals.find(
      (g) => g.kind === "character" && g.name_id === resolved,
    );
    if (!existing) {
      editor.addCharacter(resolved);
      return;
    }
    editor.cancelPick();
    editor.addError = "";
    editor.select(existing.id);
    editor.configuringId = existing.id;
  }

  function clearGoals(ids: string[]) {
    editor.closeConfigure();
    editor.addError = "";
    goals.pendingRemoveIds = new Set([...goals.pendingRemoveIds, ...ids]);
  }

  let starredGoalList = $derived(
    starredGoals(
      goals.state.goals.filter((g) => !goals.pendingRemoveIds.has(g.id)),
    ),
  );

  let aggregate = $derived.by((): AggregatedUpgradeCosts | null => {
    if (!catalog || !goals.hydrated) return null;
    return scopedGoalCosts({
      scope: costScope,
      goals: goals.state.goals,
      selectedGoal,
      starred: starredGoalList,
      pendingRemoveIds: goals.pendingRemoveIds,
      catalog,
    });
  });

  let ranksExpanded = $state(true);
</script>

<PageShell class="gap-8 planner-page">
  <header class="page-head">
    <SectionTabs section="planner" />
    <div class="page-head-text">
      <h1 class="page-title">Planner</h1>
      <p class="page-meta">Plan for characters and weapons.</p>
    </div>
  </header>

  {#if loading || !goals.hydrated}
    <LoadingState message="Loading upgrade costs…" />
  {:else if loadError}
    <EmptyState message={loadError ?? "Couldn’t load cost data"} />
  {:else if catalog}
    {#if hasUnsavedChanges || goals.unsent || goals.saving || savedVisible || saveError}
      <PlannerSaveBar
        saving={goals.saving}
        unsent={goals.unsent}
        {hasUnsavedChanges}
        {savedVisible}
        {saveError}
        {changedCount}
        onCancel={() => goals.cancel()}
        onSave={saveGoals}
      />
    {/if}

    <section class="calc-layout">
      <PlannerGoalsPanel
        goals={goals.state.goals}
        {catalog}
        selectedId={goals.state.selectedId}
        removedIds={goals.pendingRemoveIds}
        addError={editor.addError}
        addCue={!selectedGoal && editor.picking === null}
        onPick={editor.beginPick}
        onSelect={editor.select}
        onStar={editor.toggleStar}
        onReorder={editor.reorder}
        onConfigure={editor.openConfigure}
        onRemove={editor.toggleRemove}
        onClear={clearGoals}
      />

      <PlannerResultsPanel
        {catalog}
        {aggregate}
        bind:costScope
        bind:ranksExpanded
        goalCount={goals.state.goals.length}
        starredCount={starredGoalList.length}
      />
    </section>
  {/if}

  <GoalEditorModals {editor} />
</PageShell>

<style>
  .page-head {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  :global(.planner-page) {
    padding-bottom: 6rem;
  }

  .calc-layout {
    display: grid;
    grid-template-columns: minmax(14rem, 22rem) minmax(0, 1fr);
    gap: 1.5rem 1.75rem;
    align-items: start;
  }

  @media (max-width: 800px) {
    .calc-layout {
      grid-template-columns: 1fr;
    }
  }
</style>
