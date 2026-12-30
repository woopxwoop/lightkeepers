<script lang="ts">
  import { stygianFields } from "#lib/boards/battle-fights.js";
  import BossFight from "./BossFight.svelte";
  import type { SeasonProps } from "./battles-state.svelte.js";
  import SeasonRow from "./SeasonRow.svelte";

  let { season, saved }: SeasonProps = $props();

  let fields = $derived(stygianFields(season.scheduleId, saved.account, saved));
  let others = $derived(fields.reduce((sum, f) => sum + f.others.length, 0));
</script>

<SeasonRow
  {season}
  moreLabel={others ? `+${others} ${others === 1 ? "team" : "teams"}` : null}
>
  {#snippet main()}
    {#each fields as { name, icon, win }, i (i)}
      <BossFight label={name} {icon} fight={win} />
    {/each}
  {/snippet}
  {#snippet more()}
    {#each fields as { name, icon, others }, i (i)}
      <div class="column" class:empty={!others.length}>
        {#each others as fight (fight.key)}
          <BossFight label={name} {icon} {fight} under />
        {/each}
      </div>
    {/each}
  {/snippet}
</SeasonRow>

<style>
  .column {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  /* An empty column only keeps its place beside the others. */
  @container (max-width: 55.99rem) {
    .empty {
      display: none;
    }
  }
</style>
