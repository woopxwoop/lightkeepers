<script lang="ts">
  /** One banner: how close the next 5-star is, then the past ones. */
  import { assetUrl } from "#lib/asset-urls.js";
  import type { PullLane } from "#lib/pulls/pull-view.js";
  import Button from "#lib/ui/components/Button.svelte";
  import WishSlot from "#lib/ui/components/WishSlot.svelte";
  import { tilesPerRow } from "#lib/ui/one-row.js";
  import NextPlate from "./NextPlate.svelte";

  let { lane }: { lane: PullLane } = $props();

  /** A half-width lane fits 5, so plates are one size on the whole page. */
  const MOST_COLUMNS = 10;

  let width = $state(0);
  let expanded = $state(false);

  let gap = $derived(width < 400 ? 8 : 12);
  let columns = $derived(
    Math.min(MOST_COLUMNS, tilesPerRow(width, width < 400 ? 70 : 96, gap)),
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
          link={!!item?.nameId}
        />
        <strong class="pity" aria-label="{pity} pulls">{pity}</strong>
        <span class="name">{item?.name ?? "Unknown 5★"}</span>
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
  }

  .name {
    max-width: 100%;
    margin: 0.25rem 0 0.15rem;
    font-size: var(--text-sm);
    font-weight: 500;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }

  .when {
    font-size: var(--text-xs);
    line-height: 1.35;
    color: color-mix(in srgb, var(--foreground-color) 74%, transparent);
  }
</style>
