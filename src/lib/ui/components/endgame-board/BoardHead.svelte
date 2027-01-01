<script lang="ts">
  /** The line above an endgame board: its title, the cycle, and the controls. */
  import type { Snippet } from "svelte";
  import Button from "#lib/ui/components/Button.svelte";
  import { accountPath } from "#lib/ui/nav-links.js";

  let {
    title,
    changed,
    newcomer = false,
    onreset,
    meta,
    actions,
    note,
  }: {
    title: string;
    /** The player pinned a team, so the board differs from the best one. */
    changed: boolean;
    /**
     * No saved roster: offer the way to a board of their own. Not
     * `rosterPath`, whose edit mode skips the offer to import.
     */
    newcomer?: boolean;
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

  <div class="board-actions" class:beside-find={newcomer}>
    {#if changed}
      <Button variant="secondary" onclick={onreset}>Reset</Button>
    {/if}
    {@render actions()}
  </div>
  {#if newcomer}
    <a class="control control-primary find-teams" href={accountPath}
      >Find my teams</a
    >
  {/if}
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

  .beside-find {
    margin-left: auto;
  }

  /* Phones: a full row above the title, where it is easy to find. */
  @media (max-width: 640px) {
    .find-teams {
      order: -1;
      flex-basis: 100%;
      min-height: 2.75rem;
    }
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
