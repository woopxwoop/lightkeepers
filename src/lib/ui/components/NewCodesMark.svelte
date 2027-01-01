<script lang="ts">
  /**
   * Badge on the top right corner of its (positioned) parent while there are
   * new redemption codes: a Primogem if one gives them, else a dot. The button
   * says the same in its label (`newCodesLabel`).
   */
  import { newCodes } from "#lib/app/new-codes.js";
  import { assetUrl } from "#lib/asset-urls.js";

  let missing = $state(false);
</script>

{#if $newCodes?.primogems && !missing}
  <img
    class="mark"
    src={assetUrl("UI_ItemIcon_201")}
    alt=""
    width="22"
    height="22"
    onerror={() => (missing = true)}
  />
{:else if $newCodes}
  <span class="mark dot" aria-hidden="true"></span>
{/if}

<style>
  .mark {
    position: absolute;
    top: -0.8rem;
    right: -0.75rem;
    width: 1.4rem;
    height: 1.4rem;
    object-fit: contain;
    /* A dark edge, so the lines under it don't run into it. */
    filter: drop-shadow(0 0 1px var(--background-color))
      drop-shadow(0 0 1px var(--background-color));
    pointer-events: none;
  }

  .dot {
    top: -0.25rem;
    right: -0.3rem;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    filter: none;
    box-shadow: 0 0 0 2px var(--background-mid);
    background: var(--accent-1);
  }
</style>
