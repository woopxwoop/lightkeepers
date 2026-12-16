<script lang="ts">
  /** A setting: name and hint on the left, its control on the right. */
  import type { Snippet } from "svelte";

  let {
    label,
    hint,
    wide = false,
    stacked = false,
    children,
  }: {
    label: string;
    hint?: string;
    /** On phones, put the control on its own full-width line. */
    wide?: boolean;
    /** Put the control under the text at every width. */
    stacked?: boolean;
    children: Snippet;
  } = $props();
</script>

<div class="settings-row" class:wide class:stacked>
  <div class="settings-row-text">
    <span class="settings-row-label">{label}</span>
    {#if hint}
      <span class="settings-row-hint">{hint}</span>
    {/if}
  </div>
  <div class="settings-row-control">{@render children()}</div>
</div>

<style>
  .settings-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.5rem;
  }

  .settings-row + :global(.settings-row) {
    padding-top: var(--space-4);
    border-top: var(--border-width) solid rgba(255, 255, 255, 0.08);
  }

  .settings-row-text {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }

  .settings-row-label {
    font-family: var(--font-display);
    font-size: 0.9rem;
    font-weight: 500;
    color: var(--foreground-color);
  }

  .settings-row-hint {
    font-size: var(--text-sm);
    line-height: 1.4;
    color: var(--foreground-mid);
  }

  .settings-row-control {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-shrink: 0;
  }

  .settings-row.stacked {
    flex-direction: column;
    align-items: stretch;
    gap: 0.75rem;
  }

  .settings-row.stacked .settings-row-control {
    flex-direction: column;
    align-items: flex-start;
  }

  @media (max-width: 639px) {
    .settings-row {
      gap: 0.75rem;
    }

    .settings-row.wide {
      flex-direction: column;
      align-items: stretch;
    }
  }
</style>
