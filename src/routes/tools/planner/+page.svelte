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
  import { resolveCatalogCharacterId } from "#lib/planner/planner-goal-edits.js";
  import { GoalEditor } from "#lib/app/goal-editor.svelte.js";
  import {
    countChangedGoals,
    parseSavedGoalsJson,
  } from "#lib/planner/planner-draft-changes.js";
  import {
    currentScope,
    shownGoal,
    toggleGoalScope,
    type MaterialScope,
  } from "#lib/planner/material-scope.js";
  import { useGoalsDraft } from "#lib/app/goals-draft.svelte.js";
  import { isSaved } from "#lib/sync/synced-doc.js";
  import { addressUrl, nextSearchPath } from "#lib/query-state.js";
  import { MediaQuery } from "svelte/reactivity";
  import { showRosterSetup } from "#lib/stores/roster.js";
  import { auditPath, rosterPath } from "#lib/ui/nav-links.js";
  import Button from "#lib/ui/components/Button.svelte";
  import GoalEditorModals from "#lib/ui/components/GoalEditorModals.svelte";
  import PlannerItineraryGoalsModal from "#lib/ui/components/PlannerItineraryGoalsModal.svelte";
  import PlannerSaveBar from "./PlannerSaveBar.svelte";
  import PlannerGoalsPanel from "./PlannerGoalsPanel.svelte";
  import PlannerMaterials from "./PlannerMaterials.svelte";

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
  const narrow = new MediaQuery("max-width: 800px");
  /** The full goal list, which phones open over the page. */
  let seeingAll = $state(false);
  $effect(() => {
    // Widening the window closes it for good, not until the next phone width.
    if (!narrow.current) seeingAll = false;
  });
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

  const addGoal = () => editor.beginPick("character");

  function clearGoals(ids: string[]) {
    editor.closeConfigure();
    editor.addError = "";
    goals.pendingRemoveIds = new Set([...goals.pendingRemoveIds, ...ids]);
  }

  let keptGoals = $derived(
    goals.state.goals.filter((g) => !goals.pendingRemoveIds.has(g.id)),
  );

  /** Whose materials show. Not `selectedId`, which is saved with the goals. */
  let scope = $state<MaterialScope>("all");
  $effect(() => {
    // Forget a goal that left, so taking the removal back doesn't show it.
    scope = currentScope(scope, keptGoals);
  });
  let shownId = $derived(shownGoal(scope, keptGoals)?.id ?? null);

  function showMaterials(id: string) {
    editor.closeConfigure();
    seeingAll = false;
    scope = { goalId: id };
  }
</script>

<PageShell class="gap-8 planner-page">
  <header class="page-head">
    <SectionTabs section="planner" />
    <div class="page-head-text">
      <h1 class="page-title">Planner</h1>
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

    {#if goals.state.goals.length === 0}
      <div class="no-goals">
        <p>Add a goal to see what to farm today.</p>
        {#if editor.addError}
          <p class="add-error" role="alert">{editor.addError}</p>
        {/if}
        <Button variant="primary" onclick={addGoal}>Add a goal</Button>
        <a class="text-link" href={$showRosterSetup ? rosterPath : auditPath}
          >{$showRosterSetup
            ? "Set up your roster"
            : "Get suggestions from Build Audit"}</a
        >
      </div>
    {:else}
      <div class="calc-layout">
        <PlannerGoalsPanel
          goals={goals.state.goals}
          {catalog}
          {shownId}
          removedIds={goals.pendingRemoveIds}
          addError={editor.addError}
          strip={narrow.current}
          onAdd={addGoal}
          onSeeAll={() => (seeingAll = true)}
          onShow={(id) => (scope = toggleGoalScope(scope, id))}
          onStar={editor.toggleStar}
          onReorder={editor.reorder}
          onConfigure={editor.openConfigure}
          onRemove={editor.toggleRemove}
          onClear={clearGoals}
        />
        <PlannerMaterials
          goals={keptGoals}
          {catalog}
          narrow={narrow.current}
          bind:scope
        />
      </div>
    {/if}
  {/if}

  <PlannerItineraryGoalsModal
    open={seeingAll && narrow.current}
    goals={goals.state.goals}
    {catalog}
    dirty={hasUnsavedChanges || goals.unsent}
    saving={goals.saving}
    {saveError}
    addError={editor.addError}
    removedIds={goals.pendingRemoveIds}
    suspendKeys={editor.picking !== null || editor.configuringId !== null}
    onClose={() => (seeingAll = false)}
    onStar={editor.toggleStar}
    onReorder={editor.reorder}
    onStarAll={editor.starAll}
    onStarNone={editor.starNone}
    onAddCharacter={() => editor.beginPick("character")}
    onAddWeapon={() => editor.beginPick("weapon")}
    onConfigure={editor.openConfigure}
    onRemove={editor.toggleRemove}
    onSave={saveGoals}
    onCancel={() => goals.cancel()}
  />
  <GoalEditorModals
    {editor}
    switchKind
    onShowMaterials={narrow.current ? showMaterials : undefined}
  />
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
    grid-template-columns: minmax(14rem, 23.5rem) minmax(0, 1fr);
    gap: 1.5rem 2.25rem;
    align-items: start;
  }

  .no-goals {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
    padding-block: var(--space-8);
    text-align: center;
  }

  .no-goals .text-link {
    font-size: var(--text-sm);
  }

  .add-error {
    font-size: var(--text-xs);
    color: color-mix(in srgb, #e07070 85%, var(--foreground-color));
  }

  @media (max-width: 800px) {
    .calc-layout {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
