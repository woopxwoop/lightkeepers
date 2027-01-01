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
    /** No saved roster: usage is `OwnerShare`, among players who have the team. */
    newcomer: boolean;
    onshowmore: () => void;
  } = $props();
</script>

{#if time != null}
  <span>{time}s</span>
{/if}
{#if clears.length > 0}
  <ClearVideos {clears} {limit} {onshowmore} />
{/if}
{#if team && newcomer}
  <OwnerShare {team} />
{:else if team}
  <span>{boardSlotRate(team, slotKey).toFixed(0)}% usage</span>
{/if}
