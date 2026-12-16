<script lang="ts">
  /**
   * What a Crown of Insight is worth on a talent: the crown and the measured
   * 9 → 10 gain, green when required, plain when optional, dim below that.
   * Sits inline after the talent name. `iconOnly` leaves the gain to screen
   * readers and the title, where the crown is just a marker.
   */
  import { crownGainLabel, formatGain } from "#lib/characters/invest-cards.js";
  import type { TalentCrown } from "#lib/investment/upgrade-priority.js";
  import { getUiAssetUrl } from "#lib/utils.js";

  let {
    crown,
    count = 1,
    iconOnly = false,
  }: {
    crown: TalentCrown;
    /** Crowns this one stands for, when it is the best of several. */
    count?: number;
    iconOnly?: boolean;
  } = $props();

  let label = $derived(crownGainLabel(crown, count));
</script>

<span
  class="crown-gain"
  data-need={crown.need ?? "none"}
  title={iconOnly ? label : undefined}
>
  <img src={getUiAssetUrl("UI_ItemIcon_104319")} alt="" loading="lazy" />
  {#if count > 1}<span aria-hidden="true">×{count}</span>{/if}
  {#if !iconOnly}<b aria-hidden="true">{formatGain(crown.gain)}</b>{/if}
  <span class="sr-only">{label}</span>
</span>

<style>
  .crown-gain {
    position: relative;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.3rem;
    font-size: var(--text-xs);
    color: var(--foreground-mid);
    white-space: nowrap;
  }

  img {
    width: 1.1rem;
    height: 1.1rem;
    object-fit: contain;
  }

  b {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  [data-need="required"] b {
    color: var(--gain-strong);
  }

  [data-need="none"] b {
    color: var(--gain-flat);
  }
</style>
