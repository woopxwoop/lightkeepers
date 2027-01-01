<script lang="ts">
  /** A team's usage on a board without a roster, for a slot card's footer. */
  import { ownerShare } from "#lib/boards/no-roster.js";

  let { team }: { team: { usage_rate: number | null } } = $props();
</script>

<span>Used by {ownerShare(team)} of players who have this team</span>

<style>
  span {
    white-space: normal;
  }
</style>
