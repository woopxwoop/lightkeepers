<script lang="ts">
  /**
   * One "What to invest in" card: rows ranked and scaled within this card
   * only. Each row shows its gain and tier; the step being measured and
   * its range across teams live in the hover tip.
   */
  import CrownGain from "#lib/ui/components/CrownGain.svelte";
  import HoverTooltip from "#lib/ui/components/HoverTooltip.svelte";
  import WeaponIcon from "#lib/ui/components/WeaponIcon.svelte";
  import WeaponName from "#lib/ui/components/WeaponName.svelte";
  import {
    formatGain,
    INVEST_STEP,
    INVEST_TIER_SHORT,
    type InvestKind,
    type InvestRow,
  } from "#lib/characters/invest-cards.js";
  import type { TalentCrown } from "#lib/investment/upgrade-priority.js";

  type CardRow = InvestRow & {
    icon?: string | null;
    weaponKey?: string;
    rank?: string;
    /** Talents: what crowning (9 → 10) is worth. */
    crown?: TalentCrown | null;
  };

  let {
    title,
    kind,
    rows,
    simMissing = false,
  }: {
    title: string;
    kind: InvestKind;
    rows: CardRow[];
    simMissing?: boolean;
  } = $props();
</script>

<section class="invest-card">
  <h3 class="invest-title">
    {title}
    {#if simMissing}<span class="meta-sub">From the guide</span>{/if}
  </h3>
  <ul class="invest-rows">
    {#each rows as row (row.key)}
      <li class="invest-row group relative" data-tone={row.tone}>
        {#if row.weaponKey}
          <span class="invest-icon">
            <WeaponIcon
              weaponKey={row.weaponKey}
              alt=""
              class="h-full w-full object-contain"
            />
          </span>
        {:else if row.icon}
          <img class="invest-icon" src={row.icon} alt="" loading="lazy" />
        {/if}
        <span class="invest-main">
          <span class="invest-name-line">
            <span class="invest-name">
              {#if row.rank}<span class="invest-rank">{row.rank}</span>{/if}
              {#if row.weaponKey}<WeaponName
                  weaponKey={row.weaponKey}
                />{:else}{row.name}{/if}
            </span>
            {#if row.crown}<CrownGain crown={row.crown} />{/if}
          </span>
          {#if row.gain != null}
            <span class="invest-bar"
              ><span style="width: {row.bar}%"></span></span
            >
          {/if}
        </span>
        <span class="invest-value">
          {#if row.gain != null}
            <b class="invest-gain">{formatGain(row.gain)}</b>
          {/if}
          {#if row.priority}
            <span class="invest-tier">{INVEST_TIER_SHORT[row.priority]}</span>
          {/if}
        </span>
        <HoverTooltip label={row.name}>
          <div class="tip-detail-text font-semibold">{INVEST_STEP[kind]}</div>
          <div class="tip-detail-text tip-detail-text--small mt-1">
            {#if row.gain != null && row.min != null && row.max != null}
              {formatGain(row.min)} to {formatGain(row.max)} DPS
              {#if row.teams}across {row.teams}
                {row.teams === 1 ? "team" : "teams"}{/if}
            {:else}
              From the build guide, not simulated.
            {/if}
          </div>
        </HoverTooltip>
      </li>
    {/each}
  </ul>
</section>

<style>
  .invest-card {
    min-width: 0;
    padding: var(--space-3, 0.75rem) var(--space-4);
    border-radius: var(--radius-md);
    background: rgb(255 255 255 / 0.03);
    box-shadow: inset 0 0 0 var(--border-width) rgb(255 255 255 / 0.1);
  }

  .invest-title {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    margin: 0 0 0.5rem;
    font-family: var(--font-display);
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--foreground-mid);
  }

  .invest-title .meta-sub {
    letter-spacing: 0;
    text-transform: none;
  }

  .invest-rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .invest-row {
    display: grid;
    grid-template-columns: 2rem minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.65rem;
    border-radius: var(--radius-sm);
    outline-offset: 2px;
    --tone: var(--gain-flat);
    --bar: rgb(220 224 230 / 0.3);
  }

  .invest-row[data-tone="strong"] {
    --tone: var(--gain-strong);
    --bar: var(--data-1);
  }

  .invest-row[data-tone="mild"] {
    --tone: var(--gain-mild);
    --bar: color-mix(in srgb, var(--data-1) 60%, transparent);
  }

  .invest-icon {
    width: 2rem;
    height: 2rem;
    object-fit: contain;
    display: block;
  }

  .invest-main {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    min-width: 0;
  }

  .invest-name-line {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }

  .invest-name {
    min-width: 0;
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--foreground-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .invest-rank {
    margin-right: 0.35rem;
    color: var(--foreground-mid);
  }

  .invest-bar {
    display: block;
    height: 0.3rem;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.06);
    overflow: hidden;
  }

  .invest-bar > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--bar);
  }

  .invest-value {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.1rem;
    text-align: right;
  }

  .invest-gain {
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    color: var(--tone);
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }

  .invest-tier {
    font-size: var(--text-xs);
    color: var(--foreground-mid);
    opacity: 0.75;
    white-space: nowrap;
  }
</style>
