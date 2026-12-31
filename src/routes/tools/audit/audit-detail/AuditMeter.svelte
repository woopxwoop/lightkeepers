<script lang="ts">
  /**
   * One Build Audit goal: icon, name, value and a bar that fills as the goal
   * gets closer. Levels, talents and gear all use it, so they read alike.
   */
  import type { Snippet } from "svelte";

  let {
    icon = null,
    iconClass = "",
    label,
    name = label,
    reached,
    mild = false,
    currentPct = 0,
    targetPct = 100,
    newRow = false,
    mark,
    value,
    detail,
  }: {
    /** Two for a 2pc + 2pc set. */
    icon?: string | string[] | null;
    /** e.g. `stat-icon`, which tints the black stat glyphs. */
    iconClass?: string;
    /** Visible label, kept to one line on a phone. */
    label: string;
    /** Full name for screen readers. */
    name?: string;
    /** Null for a recommendation with nothing to compare it to: no bar. */
    reached: boolean | null;
    /** Unmet, but only a note: plain value, no bar. */
    mild?: boolean;
    /** Bar fill and target position, 0–100. Ignored once reached. */
    currentPct?: number;
    targetPct?: number;
    /** Start a new line of tiles here. */
    newRow?: boolean;
    /** Small marker right after the label. */
    mark?: Snippet;
    value?: Snippet;
    /** A line under the bar, for what the bar can't say. */
    detail?: Snippet;
  } = $props();

  let icons = $derived([icon ?? []].flat());
</script>

<li class="meter" class:reached class:mild class:new-row={newRow}>
  <span class="meter-head">
    <span class="meter-label">
      {#each icons as src (src)}
        <img class={["meter-icon", iconClass]} {src} alt="" loading="lazy" />
      {/each}
      <span aria-hidden="true">{label}</span>
      <span class="sr-only">{name}</span>
      {@render mark?.()}
    </span>
    {#if value}
      <span class="meter-value">
        {#if reached}<span aria-hidden="true">✓</span>{/if}
        {@render value()}
        {#if reached}<span class="sr-only">, goal met</span>{/if}
      </span>
    {/if}
  </span>
  {#if reached !== null && !mild}
    <span class="meter-bar" aria-hidden="true">
      <!-- A met goal reads as done: full bar, whatever the scale. -->
      <span class="meter-fill" style="width: {reached ? 100 : currentPct}%"
      ></span>
      {#if !reached}
        <span
          class="meter-gap"
          style="left: {currentPct}%; width: {targetPct - currentPct}%"
        ></span>
      {/if}
    </span>
  {/if}
  {@render detail?.()}
</li>

<style>
  .meter {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    min-width: 0;
    padding: 0.7rem 0.85rem;
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--foreground-color) 4%, transparent);
  }

  .new-row {
    grid-column-start: 1;
  }

  /* Wraps so "Goblet" and "Phys DMG" don't overlap at 320px. */
  .meter-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .meter-label {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
    font-size: var(--text-sm);
    font-weight: 600;
    white-space: nowrap;
  }

  .meter-icon {
    width: 1.25rem;
    height: 1.25rem;
    flex-shrink: 0;
    object-fit: contain;
  }

  .meter-value {
    position: relative;
    margin-left: auto;
    font-size: var(--text-sm);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--fix-mild);
    white-space: nowrap;
  }

  .mild .meter-value {
    color: var(--foreground-color);
  }

  /* Met: the same green as a passing artifact check. */
  .reached .meter-value {
    color: var(--gain-strong);
  }

  .meter-bar {
    position: relative;
    height: 6px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--foreground-color) 8%, transparent);
    overflow: hidden;
  }

  .meter-fill {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: var(--radius-pill);
    background: var(--display-color);
  }

  .reached .meter-fill {
    background: var(--gain-strong);
  }

  /* The stretch still to go: hatched, so it reads as "not yet" without colour alone. */
  .meter-gap {
    position: absolute;
    top: 0;
    bottom: 0;
    background: repeating-linear-gradient(
      90deg,
      var(--fix-mild) 0 3px,
      transparent 3px 6px
    );
    opacity: 0.7;
  }

  @media (max-width: 640px) {
    /* Room for "Normal", its crown and "9 → 10" on one line at 360px. */
    .meter {
      padding-inline: 0.5rem;
    }

    .meter-icon {
      width: 1.1rem;
      height: 1.1rem;
    }

    .meter-head {
      gap: 0.1rem 0.2rem;
    }

    .meter-label {
      gap: 0.3rem;
    }
  }
</style>
