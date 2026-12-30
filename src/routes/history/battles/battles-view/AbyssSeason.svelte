<script lang="ts">
  import { abyssFights } from "#lib/boards/battle-fights.js";
  import AbyssChamber from "./AbyssChamber.svelte";
  import type { SeasonProps } from "./battles-state.svelte.js";
  import SeasonRow from "./SeasonRow.svelte";

  let { season, saved }: SeasonProps = $props();

  let floors = $derived(abyssFights(season.scheduleId, saved));
  let lower = $derived(floors.slice(1));
  /** "Floor 11" or "Floors 9–11" */
  let moreLabel = $derived.by(() => {
    if (!lower.length) return null;
    const [first, last] = [lower.at(-1)!.floor, lower[0]!.floor];
    return first === last ? `Floor ${first}` : `Floors ${first}–${last}`;
  });
</script>

<SeasonRow {season} picture={season.art[0]} {moreLabel}>
  {#snippet main()}
    {#each floors[0]?.chambers ?? [] as chamber (chamber.label)}
      <AbyssChamber {chamber} />
    {/each}
  {/snippet}
  {#snippet more()}
    {#each lower.flatMap((floor) => floor.chambers) as chamber (chamber.label)}
      <AbyssChamber {chamber} />
    {/each}
  {/snippet}
</SeasonRow>
