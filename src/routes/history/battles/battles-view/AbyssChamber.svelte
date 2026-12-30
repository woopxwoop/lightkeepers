<script lang="ts">
  /** A chamber's stars and the team of each half. */
  import type { AbyssChamber } from "#lib/boards/battle-fights.js";
  import IconStar from "#lib/ui/icons/IconStar.svelte";
  import FightTime from "./FightTime.svelte";
  import TeamFaces from "./TeamFaces.svelte";

  let { chamber }: { chamber: AbyssChamber } = $props();

  const HALVES = ["1st half", "2nd half"];
</script>

<div class="chamber">
  <div class="top">
    <h3>{chamber.label}</h3>
    {#if chamber.stars !== null}
      <span class="stars">
        {#each [1, 2, 3] as star (star)}
          <IconStar size={14} filled={star <= chamber.stars} />
        {/each}
        <span class="sr-only">{chamber.stars} / 3 stars</span>
      </span>
    {/if}
  </div>
  {#if chamber.stars === null}
    <p class="none">No 3★ win saved</p>
  {:else}
    {#each chamber.halves as fight, i (i)}
      <div class="half">
        {#if fight}
          <TeamFaces team={fight.team} />
        {:else}
          <p class="none">No 3★ win saved</p>
        {/if}
        <p class="time">
          {HALVES[i]}
          {#if fight}<FightTime {fight} />{/if}
        </p>
      </div>
    {/each}
  {/if}
</div>

<style>
  .chamber {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-width: 24rem;
  }

  .top,
  .half {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }

  .half > :global(.team) {
    flex: 0 1 16.2rem;
  }

  h3 {
    font-size: var(--text-md);
    font-weight: 600;
    color: var(--foreground-color);
  }

  .stars {
    display: inline-flex;
    gap: 0.1rem;
    color: var(--foreground-color);
  }

  .time {
    display: flex;
    flex: 0 0 3.5rem;
    flex-direction: column;
    align-items: flex-end;
  }

  .time,
  .none {
    font-size: var(--text-sm);
    line-height: 1.45;
    white-space: nowrap;
    color: var(--foreground-mid);
  }
</style>
