<script lang="ts">
  /** Left side of a field card's footer: clear time, videos and usage. */
  import { boardSlotRate } from "#lib/boards/board-solutions.js";
  import type { StygianBoardSlot } from "#lib/boards/stygian-board.js";
  import OwnerShare from "#lib/ui/components/endgame-board/OwnerShare.svelte";
  import ClearVideos from "#lib/ui/components/stygian-solution-board/ClearVideos.svelte";
  import type { StygianClearVideo, StygianTeam } from "#lib/definitions.js";

  let {
    slotKey,
    team,
    time,
    clears,
    limit,
    newcomer,
    onshowmore,
  }: {
    slotKey: StygianBoardSlot;
    /** The seated team, or undefined where there is no usage to show. */
    team: StygianTeam | undefined;
    time: number | null;
    clears: StygianClearVideo[];
    limit: number;
    /** No saved roster: usage is the longer `OwnerShare` line, on its own row. */
    newcomer: boolean;
    onshowmore: () => void;
  } = $props();
</script>

{#snippet clearInfo()}
  {#if time != null}
    <span>{time}s</span>
  {/if}
  {#if clears.length > 0}
    <ClearVideos {clears} {limit} {onshowmore} />
  {/if}
{/snippet}

{#if team && newcomer}
  <div class="newcomer-lead">
    {#if time != null || clears.length > 0}
      <div class="clear-info">{@render clearInfo()}</div>
    {/if}
    <OwnerShare {team} />
  </div>
{:else}
  {@render clearInfo()}
  {#if team}
    <span>{boardSlotRate(team, slotKey).toFixed(0)}% usage</span>
  {/if}
{/if}

<style>
  /* Always two lines of usage, so the cards stay the same height. */
  .newcomer-lead {
    display: grid;
    gap: 0.25rem;
    max-width: 13rem;
    text-wrap: balance;
  }

  .clear-info {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }
</style>
