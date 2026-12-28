<script lang="ts">
  /**
   * One slot's card on the endgame board (ADR-0014): its own surface on the
   * page base with a faint hairline; a cream ring while it's the player's
   * pick or its "Other teams" tray is open.
   */
  import type { Snippet } from "svelte";

  let {
    slotKey,
    active = false,
    children,
  }: {
    slotKey: string;
    /** The player pinned this slot. */
    active?: boolean;
    children: Snippet;
  } = $props();
</script>

<article
  class="slot-card"
  class:slot-card-active={active}
  data-panel-slot={slotKey}
>
  {@render children()}
</article>

<style>
  .slot-card {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
    border-radius: 0.875rem;
    background: var(--background-mid);
    box-shadow: 0 0 0 1px rgb(255 255 255 / 0.14);
    transition: box-shadow var(--control-duration) var(--control-ease);
  }

  .slot-card-active,
  .slot-card:has(:global(.offers-toggle[aria-expanded="true"])) {
    box-shadow: 0 0 0 2px var(--display-color);
  }
</style>
