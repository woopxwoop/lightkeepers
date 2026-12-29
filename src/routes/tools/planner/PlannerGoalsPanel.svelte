<script lang="ts">
  /** The goals: a list on a wide screen, a strip of portraits on a phone. */
  import { goalReached } from "#lib/planner/goals-from-roster.js";
  import Button from "#lib/ui/components/Button.svelte";
  import GoalList from "#lib/ui/components/GoalList.svelte";
  import type { CalculatorGoal } from "#lib/types/calculator-goals.js";
  import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";
  import PlannerGoalStrip from "./PlannerGoalStrip.svelte";

  let {
    goals,
    catalog,
    shownId,
    removedIds,
    addError,
    strip,
    onAdd,
    onSeeAll,
    onShow,
    onStar,
    onReorder,
    onConfigure,
    onRemove,
    onClear,
  }: {
    goals: CalculatorGoal[];
    catalog: UpgradeCostsCatalog;
    /** The one goal whose materials show, if any. */
    shownId: string | null;
    removedIds: ReadonlySet<string>;
    addError: string;
    strip: boolean;
    onAdd: () => void;
    onSeeAll: () => void;
    onShow: (id: string) => void;
    onStar: (id: string) => void;
    onReorder: (from: number, to: number) => void;
    onConfigure: (id: string) => void;
    onRemove: (id: string) => void;
    /** Remove these goals on Save, like `onRemove`. */
    onClear: (ids: string[]) => void;
  } = $props();

  let kept = $derived(goals.filter((goal) => !removedIds.has(goal.id)));
  let reached = $derived(kept.filter(goalReached));

  let list = $state<HTMLElement>();
  let moreBelow = $state(false);
  function checkMore() {
    if (list)
      moreBelow = list.scrollTop + list.clientHeight < list.scrollHeight - 1;
  }
  $effect(() => {
    void goals.length;
    checkMore();
  });
</script>

<section class="goals-panel" class:filled={!strip}>
  <div class="goals-head">
    <h2 class="section-title">
      Goals{#if !strip}&nbsp;· {kept.length}{/if}
    </h2>
    {#if strip}
      <button type="button" class="text-link see-all" onclick={onSeeAll}
        >See all {kept.length}</button
      >
    {:else}
      <Button onclick={onAdd}>Add a goal</Button>
    {/if}
  </div>

  {#if addError}
    <p class="add-error" role="alert">{addError}</p>
  {/if}

  {#if reached.length > 0}
    <div class="goals-reached">
      <span>{reached.length} goal{reached.length === 1 ? "" : "s"} reached</span
      >
      <Button onclick={() => onClear(reached.map((goal) => goal.id))}
        >Clear</Button
      >
    </div>
  {/if}

  {#if strip}
    <PlannerGoalStrip
      {goals}
      {catalog}
      {shownId}
      {removedIds}
      {onAdd}
      {onConfigure}
    />
  {:else}
    <div
      class="goals-scroll"
      class:more-below={moreBelow}
      bind:this={list}
      onscroll={checkMore}
    >
      <GoalList
        {goals}
        {catalog}
        selectedId={shownId}
        {removedIds}
        onSelect={onShow}
        {onStar}
        {onReorder}
        {onConfigure}
        {onRemove}
      />
    </div>
  {/if}
</section>

<style>
  .goals-panel {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-width: 0;
  }

  .goals-panel.filled {
    padding: var(--space-3);
    border-radius: var(--radius-lg);
    background: var(--background-mid);
  }

  .goals-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-height: 2.25rem;
  }

  .see-all {
    padding: 0.5rem 0;
    font-size: var(--text-sm);
  }

  .goals-scroll {
    max-height: 38rem;
    overflow-y: auto;
  }

  .goals-scroll.more-below {
    mask-image: linear-gradient(#000 88%, transparent);
  }

  .goals-reached {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.4rem 0.4rem 0.4rem 0.75rem;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    font-size: var(--text-sm);
  }

  .add-error {
    font-size: var(--text-xs);
    color: color-mix(in srgb, #e07070 85%, var(--foreground-color));
  }
</style>
