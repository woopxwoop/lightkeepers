<script lang="ts">
  /** The line above an endgame board: its title, the cycle, and the controls. */
  import type { Snippet } from "svelte";
  import Button from "#lib/ui/components/Button.svelte";

  let {
    title,
    changed,
    onreset,
    meta,
    actions,
    note,
  }: {
    title: string;
    /** The player pinned a team, so the board differs from the best one. */
    changed: boolean;
    onreset: () => void;
    meta?: Snippet;
    actions: Snippet;
    /** What this cycle's data can't show yet. */
    note?: Snippet;
  } = $props();
</script>

<div class="board-head">
  <span class="section-title board-title">{changed ? "Your board" : title}</span
  >
  {#if meta}<div class="board-meta">{@render meta()}</div>{/if}

  <div class="board-actions">
    {#if changed}
      <Button variant="secondary" onclick={onreset}>Reset</Button>
    {/if}
    {@render actions()}
  </div>
</div>

{#if note}
  <p class="board-note" role="note">{@render note()}</p>
{/if}

<style>
  .board-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  /* On its own row above the title, until there is room beside it. */
  .board-meta {
    order: -1;
    flex-basis: 100%;
  }

  @media (min-width: 1024px) {
    .board-head {
      align-items: baseline;
    }

    .board-meta {
      order: 0;
      flex: 1;
    }
  }

  .board-title {
    white-space: nowrap;
  }

  .board-actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-shrink: 0;
  }

  .board-note {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--control-fill);
    color: var(--foreground-color);
    font-size: var(--text-sm);
    line-height: 1.45;
  }
</style>
