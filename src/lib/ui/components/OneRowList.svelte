<script lang="ts" generics="T">
  /**
   * A row of fixed-size tiles that shows one row at a time. When the items
   * don't fit, the row's last slot becomes "+N · Show all"; pressing it opens
   * the list in place (wrapping), and "Show less" folds it back.
   */
  import type { Snippet } from "svelte";
  import { oneRowLayout, tilesPerRow } from "#lib/ui/one-row.js";

  let {
    items,
    tile,
    /** Tile width in rem (matches the rendered tile). */
    tileRem = 4.5,
    gapRem = 0.5,
    label,
    more = 0,
    open = $bindable(false),
  }: {
    items: readonly T[];
    tile: Snippet<[T]>;
    tileRem?: number;
    gapRem?: number;
    /** What the list holds, for the button's accessible name ("weapons"). */
    label: string;
    /** Items the parent shows elsewhere, only while `open`. */
    more?: number;
    /** Every item is showing. Set by this list. */
    open?: boolean;
  } = $props();

  let width = $state(0);
  let expanded = $state(false);

  function rem(): number {
    return typeof document === "undefined"
      ? 16
      : parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  }

  let perRow = $derived(
    width > 0
      ? tilesPerRow(width, tileRem * rem(), gapRem * rem())
      : items.length,
  );
  let layout = $derived(oneRowLayout(items.length, perRow, expanded));
  $effect(() => {
    open = layout.hidden === 0;
  });
</script>

<div
  class="one-row"
  style="--tile: {tileRem}rem; --gap: {gapRem}rem;"
  bind:clientWidth={width}
>
  {#each items.slice(0, layout.shown) as item, i (i)}
    {@render tile(item)}
  {/each}
  {#if layout.toggle}
    <button
      type="button"
      class="one-row-toggle"
      aria-expanded={expanded}
      aria-label={expanded
        ? `Show fewer ${label}`
        : `Show all ${items.length + more} ${label}`}
      onclick={() => (expanded = !expanded)}
    >
      <span class="one-row-count"
        >{expanded ? "−" : `+${layout.hidden + more}`}</span
      >
      <span class="one-row-word">{expanded ? "Show less" : "Show all"}</span>
    </button>
  {/if}
</div>

<style>
  .one-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--gap);
    min-width: 0;
  }

  .one-row-toggle {
    width: var(--tile);
    height: var(--tile);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.15rem;
    border: var(--border-width) solid var(--display-color);
    border-radius: var(--radius-md);
    background: rgb(255 255 255 / 0.04);
    color: var(--foreground-color);
    cursor: pointer;
    transition: background-color 150ms ease;
  }

  .one-row-toggle:hover {
    background: rgb(255 255 255 / 0.1);
  }

  .one-row-count {
    font-family: var(--font-display, inherit);
    font-size: var(--text-lg, 1.1rem);
    font-weight: 700;
    line-height: 1;
  }

  .one-row-word {
    font-size: var(--text-xs);
    font-weight: 600;
  }
</style>
