<script lang="ts">
  /**
   * Build Audit summary: one tile per list, each a count and a filter. The
   * selected tile takes the cream fill (ADR-0012); none of them is gold.
   */
  import {
    AUDIT_FILTER_LABEL,
    type AuditFilter,
  } from "#lib/roster/audit-view.js";

  let {
    filter,
    counts,
    filters,
    artifactChecks,
    onpick,
  }: {
    filter: AuditFilter;
    counts: Record<AuditFilter, number>;
    filters: readonly AuditFilter[];
    artifactChecks: boolean;
    onpick: (filter: AuditFilter) => void;
  } = $props();

  const HINT: Record<AuditFilter, string> = $derived({
    next: artifactChecks
      ? "Below targets or artifacts off"
      : "Below level, talent or weapon targets",
    levels: "Level, talent or weapon targets",
    artifacts: "Set, main stats, ER or rolls",
    done: "Nothing to do",
    ignored: "Not checked",
  });

  let row: HTMLDivElement;

  /** The phone row scrolls: keep the selected pill in view. */
  $effect(() => {
    void filter;
    const tile = row.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!tile) return;
    const box = row.getBoundingClientRect();
    const at = tile.getBoundingClientRect();
    if (at.right > box.right) row.scrollLeft += at.right - box.right;
    else if (at.left < box.left) row.scrollLeft += at.left - box.left;
  });
</script>

<div class="tiles" role="group" aria-label="Show" bind:this={row}>
  {#each filters as id (id)}
    <button
      type="button"
      class="tile"
      class:selected={filter === id}
      aria-pressed={filter === id}
      onclick={() => onpick(id)}
    >
      <span class="tile-label">{AUDIT_FILTER_LABEL[id]}</span>
      <span class="tile-count">{counts[id]}</span>
      <span class="tile-hint">{HINT[id]}</span>
    </button>
  {/each}
</div>

<style>
  .tiles {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: var(--space-3);
  }

  .tile {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.35rem;
    min-width: 0;
    padding: 0.85rem 1rem;
    border: var(--border-width) solid transparent;
    border-radius: var(--radius-lg);
    background: var(--control-fill);
    color: var(--foreground-color);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: var(--control-transition);
  }

  .tile:hover {
    background: var(--control-fill-hover);
  }

  .tile.selected {
    background: color-mix(in srgb, var(--foreground-color) 10%, transparent);
    border-color: color-mix(in srgb, var(--foreground-color) 55%, transparent);
  }

  .tile:focus-visible {
    outline: 2px solid var(--display-color);
    outline-offset: 2px;
  }

  .tile-label {
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--foreground-mid);
  }

  .tile-count {
    font-family: var(--font-display);
    font-size: 1.75rem;
    font-weight: 600;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .tile:not(.selected) .tile-count {
    color: var(--display-color);
  }

  .tile-hint {
    font-size: var(--text-xs);
    color: var(--foreground-mid);
  }

  /* Phone: one scrolling row of pills, counts inline. */
  @media (max-width: 640px) {
    .tiles {
      display: flex;
      gap: var(--space-2);
      overflow-x: auto;
      scrollbar-width: none;
    }

    .tile {
      /* Label and count share a baseline; wrap is what lets align-content
         centre that line in the taller pill. */
      flex-flow: row wrap;
      align-items: baseline;
      align-content: center;
      flex-shrink: 0;
      gap: 0.4rem;
      min-height: 2.75rem;
      padding: 0.5rem 0.9rem;
      border-radius: var(--radius-pill);
    }

    .tile.selected {
      background: var(--display-color);
      color: var(--background-color);
    }

    .tile.selected .tile-label {
      color: var(--background-color);
    }

    .tile-label {
      font-size: var(--text-sm);
    }

    .tile-count {
      font-size: var(--text-sm);
      font-weight: 700;
    }

    .tile-hint {
      display: none;
    }
  }
</style>
