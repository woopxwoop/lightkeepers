<script lang="ts">
  import { theaterFights } from "#lib/boards/battle-fights.js";
  import BossFight from "./BossFight.svelte";
  import type { SeasonProps } from "./battles-state.svelte.js";
  import FightTime from "./FightTime.svelte";
  import SeasonRow from "./SeasonRow.svelte";
  import TeamFaces from "./TeamFaces.svelte";

  let { season, saved }: SeasonProps = $props();

  let fights = $derived(theaterFights(season.scheduleId, saved));
</script>

<SeasonRow {season} moreLabel={fights.rest.length ? "All acts" : null}>
  {#snippet main()}
    {#each fights.top as fight (fight.key)}
      <BossFight label={fight.label} icon={fight.icon} {fight} />
    {/each}
  {/snippet}
  {#snippet more()}
    {#each fights.rest as fight (fight.key)}
      <div class="act">
        <p>
          {fight.label}
          {#if fight.difficulty}
            <span class="difficulty">{fight.difficulty}</span>
          {/if}
        </p>
        <TeamFaces team={fight.team} />
        <FightTime {fight} />
      </div>
    {/each}
  {/snippet}
</SeasonRow>

<style>
  .act {
    --face-size: 3.2rem;
    display: grid;
    grid-template-columns: 4rem minmax(0, 1fr) 3.5rem;
    gap: 0.4rem;
    align-items: center;
    max-width: 24rem;
    font-size: var(--text-sm);
    font-weight: 500;
    line-height: 1.35;
    color: var(--foreground-color);
  }

  .difficulty {
    display: block;
    font-size: var(--text-xs);
    color: var(--foreground-mid);
  }
</style>
