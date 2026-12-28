<script lang="ts">
  /** Underline tabs with counts. They scroll sideways when they don't fit. */
  import { tick } from "svelte";
  import type {
    MaterialTab,
    MaterialTabId,
  } from "#lib/planner/material-cards.js";

  import Count from "#lib/ui/components/Count.svelte";
  import type { CountMotion } from "#lib/ui/count-motion.svelte.js";

  let {
    tabs,
    value,
    motion,
    onpick,
  }: {
    tabs: MaterialTab[];
    value: MaterialTabId;
    motion: CountMotion;
    onpick: (id: MaterialTabId) => void;
  } = $props();

  let bar = $state<HTMLElement>();
  let width = $state(0);
  let more = $state(false);

  function checkMore() {
    if (bar) more = bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 1;
  }
  $effect(() => {
    void width;
    void tabs;
    checkMore();
  });

  async function pick(id: MaterialTabId, focus = false) {
    onpick(id);
    await tick();
    const tab = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    tab?.scrollIntoView({ block: "nearest", inline: "center" });
    if (focus) tab?.focus({ preventScroll: true });
  }

  function onkeydown(event: KeyboardEvent, index: number) {
    const next = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    void pick(tabs[next]!.id, true);
  }
</script>

<div
  class="tabs"
  class:more
  role="tablist"
  aria-label="Kinds of material"
  bind:this={bar}
  bind:clientWidth={width}
  onscroll={checkMore}
>
  {#each tabs as { id, label, count }, index (id)}
    <button
      type="button"
      role="tab"
      id="tab-{id}"
      aria-selected={value === id}
      aria-controls={value === id ? `tabpanel-${id}` : undefined}
      tabindex={value === id ? 0 : -1}
      onclick={() => pick(id)}
      onkeydown={(event) => onkeydown(event, index)}
    >
      {label}
      {#if count !== null}<span class="count"
          ><Count value={count} {motion} /></span
        >{/if}
    </button>
  {/each}
</div>

<style>
  .tabs {
    display: flex;
    gap: 1.6rem;
    overflow-x: auto;
    border-bottom: 1px solid var(--board-border-subtle);
    scrollbar-width: none;
  }

  .tabs.more {
    mask-image: linear-gradient(90deg, #000 82%, transparent);
  }

  button {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.45rem;
    min-height: 2.5rem;
    border-bottom: 2px solid transparent;
    color: var(--foreground-mid);
    font-size: var(--text-md);
    font-weight: 600;
    white-space: nowrap;
    transition: var(--control-transition);
  }

  button:hover,
  button[aria-selected="true"] {
    color: var(--foreground-color);
  }

  button[aria-selected="true"] {
    border-bottom-color: var(--foreground-color);
  }

  button:focus-visible {
    box-shadow: inset var(--focus-ring);
  }

  .count {
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  @media (max-width: 800px) {
    .tabs {
      margin-right: -7vw;
      padding-right: 7vw;
    }
  }
</style>
