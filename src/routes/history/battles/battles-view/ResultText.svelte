<script lang="ts">
  /** A season's result: "296s", "9 / 9 ★" or "7+ / 10 acts". */
  import type { SeasonResult } from "#lib/boards/battle-history.js";
  import IconStar from "#lib/ui/icons/IconStar.svelte";

  let {
    result,
    small = false,
  }: {
    result: SeasonResult;
    /** In a history row, where all but the number is under 18px. */
    small?: boolean;
  } = $props();

  const UNITS = { acts: "acts", fights: "fights", arcana: "Arcana" };
</script>

<span class="result" class:small>
  {#if result.kind === "none"}
    <span class="none">{result.text}</span>
  {:else if result.kind === "time"}
    <span class="value">{result.seconds}s</span>
  {:else}
    <span class="value">{result.value}{result.plus ? "+" : ""}</span>
    {#if result.total}<span class="total">/ {result.total}</span>{/if}
    {#if result.kind === "stars"}
      <span class="star">
        <IconStar filled size={small ? 18 : 22} />
        <span class="sr-only">stars</span>
      </span>
    {:else}
      <span class="unit">{UNITS[result.kind]}</span>
    {/if}
  {/if}
</span>

<style>
  .result {
    display: inline-flex;
    align-items: baseline;
    gap: 0.4rem;
    white-space: nowrap;
    font-family: var(--font-display);
    font-weight: 600;
    line-height: 1;
    color: var(--display-color);
  }

  .value {
    font-size: var(--result-size);
  }

  .total {
    font-size: calc(var(--result-size) * 0.55);
    color: color-mix(in srgb, var(--display-color) 78%, transparent);
  }

  .unit,
  .none {
    font-size: calc(var(--result-size) * 0.5);
    color: color-mix(in srgb, var(--display-color) 78%, transparent);
  }

  .none {
    color: inherit;
  }

  .star {
    color: var(--display-color);
    font-size: 1.125rem;
  }

  .star :global(svg) {
    display: inline;
  }

  .small .total,
  .small .unit,
  .small .none {
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }
</style>
