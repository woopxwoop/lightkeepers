<script lang="ts" module>
  export type Extreme = "peak" | "low";
</script>

<script lang="ts">
  import type { UsageHeadline } from "#lib/characters/character-analytics-view.js";

  /**
   * Headline tiles. Peak / Low call out their version on the chart: hover
   * previews it (`hovered`), a click pins it (`pinned`, for touch).
   */
  let {
    headline,
    compact = false,
    hovered = $bindable(null),
    pinned = $bindable(null),
  }: {
    headline: UsageHeadline;
    compact?: boolean;
    hovered?: Extreme | null;
    pinned?: Extreme | null;
  } = $props();

  const extremes = ["peak", "low"] as const;
  const pct = (v: number) => `${v.toFixed(1)}%`;
</script>

<div class="stats" class:compact>
  <div class="stat">
    <span class="stat-label">Usage now</span>
    <span class="stat-value">
      {pct(headline.now)}
      {#if headline.delta !== null && Math.abs(headline.delta) >= 0.05}
        <span
          class="delta"
          class:down={headline.delta < 0}
          aria-label="{headline.delta > 0 ? 'up' : 'down'} {Math.abs(
            headline.delta,
          ).toFixed(1)} points since last version"
          >{headline.delta > 0 ? "▲" : "▼"}
          {Math.abs(headline.delta).toFixed(1)}</span
        >
      {/if}
    </span>
  </div>
  <div class="stat">
    <span class="stat-label">Ownership</span>
    <span class="stat-value">{pct(headline.ownership)}</span>
  </div>
  {#each compact ? [] : extremes as which (which)}
    <button
      type="button"
      class="stat stat-button"
      aria-pressed={pinned === which}
      onpointerenter={() => (hovered = which)}
      onpointerleave={() => (hovered = null)}
      onfocus={() => (hovered = which)}
      onblur={() => (hovered = null)}
      onclick={() => (pinned = pinned === which ? null : which)}
    >
      <span class="stat-label">{which === "peak" ? "Peak" : "Low"}</span>
      <span class="stat-value">
        {pct(headline[which].rate)}
        <span class="stat-ver">{headline[which].label}</span>
      </span>
    </button>
  {/each}
</div>

<style>
  .stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-2);
    margin: 0 0 var(--space-4);
  }

  @media (max-width: 40rem) {
    .stats {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .stats.compact {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .stat {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    margin: 0;
    padding: 0.65rem 0.8rem;
    border-radius: var(--radius-md, 10px);
    background: var(--control-fill);
    text-align: left;
    font: inherit;
    color: inherit;
  }

  .stat-button {
    border: 0;
    cursor: pointer;
    box-shadow: inset 0 0 0 1px transparent;
    transition:
      background-color 120ms ease,
      box-shadow 120ms ease;
  }

  .stat-button:hover,
  .stat-button:focus-visible {
    background: var(--control-fill-hover);
  }

  .stat-button[aria-pressed="true"] {
    box-shadow: inset 0 0 0 1px
      color-mix(in srgb, var(--foreground-color) 55%, transparent);
  }

  .stat-label {
    color: var(--foreground-mid);
    font-size: var(--text-xs);
    font-weight: 500;
  }

  .stat-value {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    margin: 0;
    color: var(--display-color);
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
  }

  .delta,
  .stat-ver {
    font-family: var(--font-body);
    font-size: var(--text-xs);
    font-weight: 600;
  }

  .delta {
    color: #7fd6a0;
  }

  .delta.down {
    color: #f08a7e;
  }

  .stat-ver {
    color: var(--foreground-mid);
    font-weight: 500;
  }
</style>
