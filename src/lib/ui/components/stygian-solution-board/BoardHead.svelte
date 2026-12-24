<script lang="ts">
  import Select from "#lib/ui/components/Select.svelte";
  import Button from "#lib/ui/components/Button.svelte";
  import {
    STYGIAN_SOLVER_MODE_OPTIONS_RELEASE,
    type StygianSolverMode,
  } from "#lib/definitions.js";

  let {
    videoOnly = false,
    changed,
    modeHint,
    solverMode,
    onsolvermode,
    onreset,
  }: {
    /** The player pinned a slot, so the board differs from the best one. */
    videoOnly?: boolean;
    changed: boolean;
    modeHint: string;
    solverMode: StygianSolverMode;
    onsolvermode: (value: StygianSolverMode) => void;
    onreset: () => void;
  } = $props();
</script>

<div class="board-head">
  <div class="board-head-left">
    <span class="eyebrow board-eyebrow"
      >{changed ? "Your board" : "Best board"}</span
    >
    <p class="mode-hint">{modeHint}</p>
  </div>

  <div class="board-actions">
    {#if changed}
      <Button variant="secondary" onclick={onreset}>Reset</Button>
    {/if}
    {#if videoOnly}
      <span class="page-meta">Video clears</span>
    {:else}
      <Select
        class="solver-mode-select"
        aria-label="Stygian solution source"
        fit="value"
        options={[...STYGIAN_SOLVER_MODE_OPTIONS_RELEASE]}
        bind:value={() => solverMode, onsolvermode}
      />
    {/if}
  </div>
</div>

<style>
  .board-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  @media (max-width: 640px) {
    .board-head {
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--space-2);
    }
  }

  .board-head-left {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.2rem;
    min-width: 0;
    flex: 1 1 auto;
  }

  .board-eyebrow {
    color: var(--foreground-color);
    white-space: nowrap;
  }

  .mode-hint {
    margin: 0;
    max-width: 28rem;
    font-size: var(--text-xs);
    line-height: 1.4;
    color: var(--foreground-mid);
  }

  .board-actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-shrink: 0;
    min-width: 0;
  }

  @media (max-width: 640px) {
    .board-actions {
      flex: 1 1 auto;
      justify-content: flex-end;
    }

    .board-actions :global(.solver-mode-select) {
      min-width: 0;
      max-width: min(10.5rem, 46vw);
    }

    .board-actions :global(.solver-mode-select .select-trigger) {
      max-width: 100%;
    }
  }
</style>
