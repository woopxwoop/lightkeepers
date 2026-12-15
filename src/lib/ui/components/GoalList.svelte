<script lang="ts">
  import type { GoalCrown } from "#lib/planner/goal-crowns.js";
  import { goalRowIcon, goalRowSummary } from "#lib/planner/goal-row.js";
  import { itineraryGoalLabel } from "#lib/planner/planner-itinerary.js";
  import { shownEmotes } from "#lib/stores/preferences.js";
  import type { CalculatorGoal } from "#lib/types/calculator-goals.js";
  import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";
  import CrownGain from "#lib/ui/components/CrownGain.svelte";
  import IconCog from "#lib/ui/icons/IconCog.svelte";
  import IconGripVertical from "#lib/ui/icons/IconGripVertical.svelte";
  import IconStar from "#lib/ui/icons/IconStar.svelte";
  import IconX from "#lib/ui/icons/IconX.svelte";

  let {
    goals,
    catalog = null,
    selectedId = null,
    removedIds = new Set<string>(),
    crowns,
    onSelect,
    onStar,
    onReorder,
    onConfigure,
    onRemove,
  }: {
    goals: CalculatorGoal[];
    catalog?: UpgradeCostsCatalog | null;
    selectedId?: string | null;
    /** Soft-deleted rows stay visible with a strike until Save. */
    removedIds?: ReadonlySet<string>;
    /** Suggested crowns by goal id, shown under the goal's summary. */
    crowns?: ReadonlyMap<string, GoalCrown[]>;
    onSelect?: (id: string) => void;
    onStar: (id: string) => void;
    onReorder: (from: number, to: number) => void;
    onConfigure?: (id: string) => void;
    onRemove?: (id: string) => void;
  } = $props();

  let dragFrom = $state<number | null>(null);
  let dragOver = $state<number | null>(null);
  let reorderAnnounce = $state("");

  function startReorder(e: PointerEvent, index: number) {
    if (e.button !== 0) return;
    if (goals.length < 2) return;
    if (removedIds.has(goals[index]?.id ?? "")) return;
    e.preventDefault();
    const target = e.currentTarget;
    if (target instanceof HTMLElement) target.setPointerCapture(e.pointerId);
    dragFrom = index;
    dragOver = index;
  }

  function moveReorder(e: PointerEvent) {
    if (dragFrom == null) return;
    const hit = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest("[data-goal-index]");
    if (!(hit instanceof HTMLElement)) return;
    const next = Number(hit.dataset.goalIndex);
    if (Number.isInteger(next)) dragOver = next;
  }

  function endReorder() {
    if (dragFrom != null && dragOver != null && dragFrom !== dragOver) {
      onReorder(dragFrom, dragOver);
    }
    dragFrom = null;
    dragOver = null;
  }

  function onReorderKey(e: KeyboardEvent, index: number) {
    const goal = goals[index];
    if (!goal || removedIds.has(goal.id)) return;
    const label = itineraryGoalLabel(goal, catalog);
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (index <= 0) {
        reorderAnnounce = `${label} is already first`;
        return;
      }
      onReorder(index, index - 1);
      reorderAnnounce = `${label} moved to position ${index}`;
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (index >= goals.length - 1) {
        reorderAnnounce = `${label} is already last`;
        return;
      }
      onReorder(index, index + 1);
      reorderAnnounce = `${label} moved to position ${index + 2}`;
    }
  }
</script>

<ul class="goal-list">
  {#each goals as goal, i (goal.id)}
    {@const active = goal.id === selectedId}
    {@const removed = removedIds.has(goal.id)}
    {@const label = itineraryGoalLabel(goal, catalog)}
    {@const icon = goalRowIcon(goal, catalog, $shownEmotes)}
    {@const summary = goalRowSummary(goal, catalog)}
    {@const starred = !!goal.starred && !removed}
    {@const goalCrowns = removed ? undefined : crowns?.get(goal.id)}
    {#snippet face()}
      {#if icon}
        <img
          class="goal-icon"
          src={icon}
          alt=""
          width="32"
          height="32"
          loading="lazy"
        />
      {:else}
        <span class="goal-icon goal-icon-fallback"></span>
      {/if}
      <span class="goal-text">
        <span class="meta-name">{label}</span>
        <span class="meta-sub">{summary}</span>
      </span>
    {/snippet}
    <li
      class="goal-item"
      class:is-active={active && !removed}
      class:is-removed={removed}
      class:is-dragging={dragFrom === i}
      class:is-drop={dragOver === i && dragFrom !== null && dragFrom !== i}
      data-goal-index={i}
      aria-current={active && !removed ? "true" : undefined}
    >
      <button
        type="button"
        class="goal-drag"
        aria-label={`Reorder ${label}, position ${i + 1} of ${goals.length}`}
        disabled={goals.length < 2 || removed}
        onpointerdown={(e) => startReorder(e, i)}
        onpointermove={moveReorder}
        onpointerup={endReorder}
        onpointercancel={endReorder}
        onkeydown={(e) => onReorderKey(e, i)}
      >
        <IconGripVertical size={16} />
      </button>
      {#if onSelect && !removed}
        <button
          type="button"
          class="goal-select"
          onclick={() => onSelect(goal.id)}
        >
          {@render face()}
        </button>
      {:else}
        <div class="goal-select">
          {@render face()}
        </div>
      {/if}
      <button
        type="button"
        class="goal-icon-btn goal-star"
        class:is-on={starred}
        aria-pressed={starred}
        aria-label={`Star ${label} for the farming itinerary`}
        disabled={removed}
        onclick={() => onStar(goal.id)}
      >
        <IconStar size={16} filled={starred} />
      </button>
      {#if onConfigure}
        <button
          type="button"
          class="goal-icon-btn"
          aria-label={`Configure ${label}`}
          disabled={removed}
          onclick={() => onConfigure(goal.id)}
        >
          <IconCog size={16} />
        </button>
      {/if}
      {#if onRemove}
        <button
          type="button"
          class="goal-icon-btn"
          class:is-undo={removed}
          aria-label={removed ? `Keep ${label}` : `Remove ${label}`}
          onclick={() => onRemove(goal.id)}
        >
          <IconX size={16} />
        </button>
      {/if}
      {#if goalCrowns}
        <ul class="goal-crowns" aria-label={`Suggested crowns for ${label}`}>
          {#each goalCrowns as { slot, label: talent, crown } (slot)}
            <li>
              <span class="meta-sub">{talent}</span>
              <CrownGain {crown} />
            </li>
          {/each}
        </ul>
      {/if}
    </li>
  {/each}
</ul>
<p class="sr-only" aria-live="polite">{reorderAnnounce}</p>

<style>
  .goal-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .goal-item {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-auto-flow: column;
    gap: 0.1rem;
    align-items: center;
    padding: 0.3rem 0.3rem 0.3rem 0.2rem;
    border-radius: var(--radius-md);
    border: var(--border-width) solid transparent;
    background: transparent;
  }

  /* Everything but the crown line shares the first row. */
  .goal-item > * {
    grid-row: 1;
  }

  /* Own row, so it can run under the buttons on a phone. The inset lines it
     up with the goal name: select padding + icon + gap. */
  .goal-item > .goal-crowns {
    grid-row: 2;
    /* Through the implicit button columns, which `-1` would miss. */
    grid-column: 2 / span 4;
    list-style: none;
    margin: 0;
    padding: 0 0.25rem 0.15rem calc(0.25rem + 32px + 0.55rem);
    display: flex;
    flex-wrap: wrap;
    gap: 0.1rem 0.85rem;
  }

  .goal-crowns li {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .goal-item.is-dragging {
    opacity: 0.55;
  }

  .goal-item.is-drop {
    border-color: var(--accent-1);
  }

  .goal-item.is-removed {
    opacity: 0.55;
  }

  .goal-item.is-removed .goal-select {
    position: relative;
  }

  .goal-item.is-removed .goal-select::after {
    content: "";
    position: absolute;
    left: 0.25rem;
    right: 0.25rem;
    top: 50%;
    height: 1.5px;
    background: color-mix(in srgb, var(--foreground-color) 55%, transparent);
    pointer-events: none;
  }

  .goal-drag {
    width: 1.85rem;
    height: 1.85rem;
    display: grid;
    place-items: center;
    border: none;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--foreground-mid);
    cursor: grab;
    touch-action: none;
  }

  .goal-drag:hover:not(:disabled) {
    color: var(--foreground-color);
  }

  .goal-drag:disabled {
    opacity: 0.35;
    cursor: default;
  }

  .goal-item.is-dragging .goal-drag {
    cursor: grabbing;
  }

  .goal-item:hover {
    background: color-mix(in srgb, var(--foreground-color) 7%, transparent);
  }

  .goal-item.is-active {
    background: var(--surface-selected);
    border-color: var(--accent-1);
  }

  .goal-select {
    display: grid;
    grid-template-columns: 32px 1fr;
    gap: 0.55rem;
    align-items: center;
    min-width: 0;
    padding: 0.15rem 0.25rem;
    border: none;
    border-radius: var(--radius-sm);
    background: transparent;
    text-align: left;
    cursor: pointer;
    color: inherit;
  }

  div.goal-select {
    cursor: default;
  }

  .goal-icon {
    width: 32px;
    height: 32px;
    object-fit: contain;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--foreground-color) 6%, transparent);
  }

  .goal-icon-fallback {
    display: block;
  }

  .goal-text {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }

  .goal-text .meta-name,
  .goal-text .meta-sub {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .goal-icon-btn {
    width: 1.85rem;
    height: 1.85rem;
    display: grid;
    place-items: center;
    border: none;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--foreground-mid);
    cursor: pointer;
  }

  .goal-icon-btn:hover:not(:disabled) {
    color: var(--foreground-color);
    background: color-mix(in srgb, var(--foreground-color) 10%, transparent);
  }

  .goal-icon-btn:disabled {
    opacity: 0.35;
    cursor: default;
  }

  .goal-icon-btn.is-undo {
    color: var(--foreground-color);
  }

  .goal-star.is-on,
  .goal-star.is-on:hover {
    color: var(--accent-1);
  }
</style>
