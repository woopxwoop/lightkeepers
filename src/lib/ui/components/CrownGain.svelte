<script lang="ts">
  /**
   * What a Crown of Insight is worth on a talent: the crown and the measured
   * 9 → 10 gain. Green marks a required crown; an optional one stays plain.
   */
  import { crownGainLabel, formatGain } from "#lib/characters/invest-cards.js";
  import type { TalentCrown } from "#lib/investment/upgrade-priority.js";
  import { getUiAssetUrl } from "#lib/utils.js";

  let {
    crown,
    count = 1,
  }: {
    crown: TalentCrown;
    /** Crowns this one stands for, when it is the best of several. */
    count?: number;
  } = $props();
</script>

<span class="crown-gain" class:required={crown.need === "required"}>
  <img src={getUiAssetUrl("UI_ItemIcon_104319")} alt="" loading="lazy" />
  {#if count > 1}<span aria-hidden="true">×{count}</span>{/if}
  <b aria-hidden="true">{formatGain(crown.gain)}</b>
  <span class="sr-only">{crownGainLabel(crown, count)}</span>
</span>

<style>
  .crown-gain {
    display: inline-flex;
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

  .required b {
    color: var(--gain-strong);
  }
</style>
