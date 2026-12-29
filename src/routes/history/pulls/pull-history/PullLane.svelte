<script lang="ts">
  /** One banner: how close the next 5-star is, then the past ones. */
  import { innerWidth } from "svelte/reactivity/window";
  import { assetUrl } from "#lib/asset-urls.js";
  import type { PullLane } from "#lib/pulls/pull-view.js";
  import Button from "#lib/ui/components/Button.svelte";
  import WishSlot from "#lib/ui/components/WishSlot.svelte";
  import { tilesPerRow } from "#lib/ui/one-row.js";
  import { softHyphens } from "#lib/ui/soft-hyphens.js";
  import NextPlate from "./NextPlate.svelte";

  let { lane }: { lane: PullLane } = $props();

  /** In a half-width lane. Large monitors get larger plates after this. */
  const MOST_COLUMNS = 9;
  /** Between two half-width lanes, as in HistoryView. */
  const LANE_GAP = 24;

  let width = $state(0);
  let expanded = $state(false);

  /** Twice a half-width lane's plates, so they are one size on the whole page. */
  let halves = $derived(
    (innerWidth.current ?? 0) >= 960 && width > innerWidth.current! / 2 ? 2 : 1,
  );
  let half = $derived(halves === 2 ? (width - LANE_GAP) / 2 : width);
  let gap = $derived(half < 400 ? 8 : 12);
  let columns = $derived(
    halves *
      Math.min(MOST_COLUMNS, tilesPerRow(half, half < 400 ? 56 : 64, gap)),
  );
  let room = $derived(columns - (lane.next ? 1 : 0));
  let shown = $derived(expanded ? lane.past : lane.past.slice(0, room));
</script>

<section aria-label={lane.title}>
  <header>
    <h2 class="section-title">{lane.title}</h2>
    {#if lane.past.length > room}
      <Button
        class="show-all"
        aria-expanded={expanded}
        onclick={() => (expanded = !expanded)}
      >
        {expanded ? "Show less" : `Show all ${lane.past.length}`}
      </Button>
    {/if}
  </header>
  <ol bind:clientWidth={width} style:--columns={columns} style:--gap="{gap}px">
    {#if lane.next}
      <li><NextPlate next={lane.next} /></li>
    {/if}
    {#each shown as { id, item, pity, date, offBanner } (id)}
      <li>
        <WishSlot
          empty={!item}
          name={item?.name ?? "Unknown 5★"}
          nameId={item?.nameId}
          art={item?.art ? assetUrl(item.art) : null}
          fallbackArt={item?.icon ? assetUrl(item.icon) : null}
          link={false}
        />
        <strong class="pity" aria-label="{pity} pulls">{pity}</strong>
        <span class="name">
          <!-- Each word moves to its own line before it breaks. -->
          {#each (item?.name ?? "Unknown 5★").split(" ") as word, i (i)}
            {i ? " " : ""}<span>{softHyphens(word)}</span>
          {/each}
        </span>
        <span class="when">{date}</span>
        {#if offBanner}<span class="when">Off-banner</span>{/if}
      </li>
    {/each}
  </ol>
</section>

<style>
  section {
    min-width: 0;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 2.25rem;
    margin-bottom: 0.75rem;
  }

  header :global(.show-all) {
    min-height: 2.25rem;
    padding-inline: 0.85rem;
    font-family: var(--font-display);
    font-weight: 600;
  }

  ol {
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    gap: 1.75rem var(--gap);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    text-align: center;
  }

  .pity {
    margin-top: 0.6rem;
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
    color: var(--display-color);
  }

  .name {
    /* Long names use some of the gap too. */
    max-width: calc(100% + 6px);
    margin: 0.25rem -3px 0.15rem;
    font-size: var(--text-xs);
    font-weight: 500;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  .name span {
    display: inline-block;
    max-width: 100%;
  }

  .when {
    white-space: nowrap;
    font-size: var(--text-xs);
    line-height: 1.35;
    color: color-mix(in srgb, var(--foreground-color) 74%, transparent);
  }
</style>
