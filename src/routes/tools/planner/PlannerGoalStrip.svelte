<script lang="ts">
  /** Goals as portraits to swipe through. Tapping one edits it. */
  import { goalRowIcon, goalRowSummary } from "#lib/planner/goal-row.js";
  import { itineraryGoalLabel } from "#lib/planner/planner-itinerary.js";
  import { shownEmotes } from "#lib/stores/preferences.js";
  import IconStar from "#lib/ui/icons/IconStar.svelte";
  import type { CalculatorGoal } from "#lib/types/calculator-goals.js";
  import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";

  let {
    goals,
    catalog,
    shownId,
    removedIds,
    onAdd,
    onConfigure,
  }: {
    goals: CalculatorGoal[];
    catalog: UpgradeCostsCatalog;
    shownId: string | null;
    removedIds: ReadonlySet<string>;
    onAdd: () => void;
    onConfigure: (id: string) => void;
  } = $props();
</script>

<ul class="strip">
  <li>
    <button
      type="button"
      class="face add"
      aria-label="Add a goal"
      onclick={onAdd}>+</button
    >
  </li>
  {#each goals as goal (goal.id)}
    {@const name = itineraryGoalLabel(goal, catalog)}
    {@const icon = goalRowIcon(goal, catalog, $shownEmotes)}
    <li>
      <button
        type="button"
        class="goal"
        class:is-shown={goal.id === shownId}
        aria-current={goal.id === shownId ? "true" : undefined}
        aria-label={`Configure ${name}, ${goalRowSummary(goal, catalog)}`}
        disabled={removedIds.has(goal.id)}
        onclick={() => onConfigure(goal.id)}
      >
        <span class="face">
          {#if icon}
            <img src={icon} alt="" width="64" height="64" loading="lazy" />
          {/if}
          {#if goal.starred}
            <span class="star"><IconStar size={11} filled /></span>
          {/if}
        </span>
        <span class="name">{name}</span>
      </button>
    </li>
  {/each}
</ul>

<style>
  .strip {
    display: flex;
    gap: var(--space-2);
    /* Runs to the edge of the screen, so it's clear there is more. */
    margin-right: -7vw;
    padding: 3px 7vw 3px 3px;
    margin-left: -3px;
    overflow-x: auto;
    scrollbar-width: none;
  }

  li {
    flex: none;
    width: 4rem;
  }

  .face {
    position: relative;
    display: block;
    width: 4rem;
    height: 4rem;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: var(--surface-inset);
  }

  .face img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .add {
    background: var(--control-fill-hover);
    font-size: 1.5rem;
    color: var(--display-color);
    font-weight: 600;
  }

  .goal {
    display: block;
    width: 100%;
  }

  .is-shown .face {
    outline: 2px solid var(--display-color);
    outline-offset: -2px;
  }

  .goal:disabled {
    opacity: 0.4;
  }

  .goal:focus-visible {
    border-radius: var(--radius-lg);
  }

  .star {
    position: absolute;
    top: 0.2rem;
    right: 0.2rem;
    display: grid;
    place-items: center;
    width: 1.125rem;
    height: 1.125rem;
    border-radius: var(--radius-pill);
    background: var(--background-color);
  }

  .name {
    display: block;
    margin-top: 0.3rem;
    overflow: hidden;
    font-size: var(--text-xs);
    font-weight: 600;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
