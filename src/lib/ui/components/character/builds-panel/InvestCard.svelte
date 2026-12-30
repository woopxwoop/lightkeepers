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
    INVEST_TIER_SHORT,
    investTip,
    type InvestKind,
  } from "#lib/characters/invest-cards.js";
  import type { InvestCardRow } from "#lib/characters/invest-sections.js";

  let {
    title,
    kind,
    rows,
    simMissing = false,
  }: {
    title: string;
    kind: InvestKind;
    rows: InvestCardRow[];
    simMissing?: boolean;
  } = $props();
</script>

<section class="invest-card">
  <h3 class="invest-title">
    {title}
    {#if simMissing}<span class="meta-sub">From the guide</span>{/if}
  </h3>
  {#if kind === "talent"}
    <ol class="talents">
      {#each rows as row (row.key)}
        <li>
          {#if row.icon}<img
              class="talent-icon"
              class:dim={row.level === 1}
              src={row.icon}
              alt=""
            />{/if}
          {row.name}
          <div class="talent-level">
            {#if row.gain != null}
              {@const [step, range] = investTip(kind, row)}
              <button
                type="button"
                class="group"
                aria-label={row.name + " Lv " + row.level}
              >
                Lv {row.level}
                <HoverTooltip label={row.name}>
                  <div class="tip-detail-text font-semibold">
                    {step} · {formatGain(row.gain)} DPS
                  </div>
                  <div class="tip-detail-text tip-detail-text--small mt-1">
                    {range}
                  </div>
                  {#if row.crown}<div
                      class="tip-detail-text tip-detail-text--small mt-1"
                    >
                      Lv 9 → 10 · {formatGain(row.crown.gain)} DPS
                    </div>{/if}
                </HoverTooltip>
              </button>
            {:else}
              Lv {row.level}
            {/if}
            {#if row.level === 10 && row.crown}<CrownGain
                crown={row.crown}
                iconOnly
              />{/if}
          </div>
        </li>
      {/each}
    </ol>
  {:else}
    <ul class="invest-rows">
      {#each rows as row (row.key)}
        {@const [step, range] = investTip(kind, row)}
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
            <div class="tip-detail-text font-semibold">{step}</div>
            <div class="tip-detail-text tip-detail-text--small mt-1">
              {range}
            </div>
          </HoverTooltip>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .invest-card {
    min-width: 0;
    padding: var(--space-3, 0.75rem) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--control-fill);
  }

  .invest-title {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    margin: 0 0 0.5rem;
    font-family: var(--font-display);
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--foreground-mid);
  }

  .invest-title .meta-sub {
    letter-spacing: 0;
    text-transform: none;
  }

  .talents {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-3);
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .talents li {
    display: grid;
    justify-items: center;
    gap: 0.25rem;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--foreground-color);
  }
  .talent-icon {
    width: 2.75rem;
    height: 2.75rem;
    object-fit: contain;
  }
  .dim {
    opacity: 0.4;
  }
  .talent-level {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 1rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .talent-level button {
    cursor: pointer;
    text-decoration: underline dotted 1px;
    text-underline-offset: 4px;
    min-height: 1.5rem;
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
