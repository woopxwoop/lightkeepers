<script lang="ts">
  /**
   * What a suggested Crown of Insight is worth on one talent: tier and the
   * measured 9 → 10 gain, so characters can be compared before spending one.
   */
  import {
    formatGain,
    INVEST_TIER_SHORT,
    investTone,
  } from "#lib/characters/invest-cards.js";
  import type { TalentCrown } from "#lib/investment/upgrade-priority.js";
  import { getUiAssetUrl } from "#lib/utils.js";

  let { crown }: { crown: TalentCrown } = $props();

  /** Solid reads a step quieter than Essential / Major. */
  let tone = $derived(
    crown.tier === "solid" ? "mild" : investTone(crown.tier),
  );
</script>

<span class="crown-gain" data-tone={tone}>
  <img src={getUiAssetUrl("UI_ItemIcon_104319")} alt="" loading="lazy" />
  <span>Crown · {INVEST_TIER_SHORT[crown.tier]}</span>
  <b>{formatGain(crown.gain)}</b>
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
    color: var(--gain-mild);
  }

  [data-tone="strong"] b {
    color: var(--gain-strong);
  }
</style>
