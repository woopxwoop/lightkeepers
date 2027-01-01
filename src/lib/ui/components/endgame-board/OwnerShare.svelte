<script lang="ts">
  /**
   * A team's usage on a board without a roster, for a slot card's footer. The
   * tooltip says who it is measured among.
   */
  import { ownerShare } from "#lib/boards/no-roster.js";
  import HoverTooltip from "#lib/ui/components/HoverTooltip.svelte";

  let { team }: { team: { usage_rate: number | null } } = $props();
</script>

<button type="button" class="owner-share relative group">
  {ownerShare(team)} usage
  <HoverTooltip label="Usage">
    <div class="tip-detail-text">
      Used by {ownerShare(team)} of players who have this team
    </div>
  </HoverTooltip>
</button>

<style>
  /* Same cue as InfoPopover's trigger, which sits beside it on Stygian. */
  .owner-share {
    padding: 0;
    border: 0;
    background: transparent;
    font: inherit;
    color: inherit;
    cursor: pointer;
    text-decoration: underline dotted;
    text-underline-offset: 0.15em;
    transition: var(--control-transition);
  }

  .owner-share:hover {
    color: var(--foreground-color);
  }
</style>
