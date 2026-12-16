<script lang="ts">
  import HoverTooltip from "#lib/ui/components/HoverTooltip.svelte";
  /**
   * This character's own pull upgrades in the selected team, measured
   * against that team's baseline with every teammate left unchanged.
   */
  import { onMount } from "svelte";
  import { getInvestmentCached, loadInvestment } from "#lib/app/investment.js";
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";
  import WeaponIcon from "#lib/ui/components/WeaponIcon.svelte";
  import {
    changesByCharacter,
    findTeam,
    teamUpgrades,
  } from "#lib/characters/team-upgrades.js";
  import WeaponName from "#lib/ui/components/WeaponName.svelte";
  import type { InvestmentFile } from "#lib/types/investment.js";
  import type { CharacterOwned } from "#lib/definitions.js";

  let {
    members,
    goodKey,
    goodKeyMap,
  }: {
    members: string[];
    goodKey: string;
    goodKeyMap: Map<string, CharacterOwned>;
  } = $props();

  let investment = $state<InvestmentFile | null>(getInvestmentCached());

  onMount(() => {
    if (!investment) {
      loadInvestment()
        .then((file) => (investment = file))
        .catch(() => {});
    }
  });

  let team = $derived(investment ? findTeam(investment.teams, members) : null);
  let upgrades = $derived(team ? teamUpgrades(team, goodKey) : null);

  /** Below this a pull barely changes damage in this team: shown grey, no bar. */
  const MEANINGFUL_GAIN = 2;

  /** Bars share one scale with a 10% floor, so a team of tiny gains has tiny bars. */
  let top = $derived(
    Math.max(
      10,
      ...(upgrades?.tiers.flatMap((t) => t.rows.map((r) => r.gain)) ?? []),
    ),
  );

  /** Signed, with a real minus; anything that rounds to zero is "0.0%". */
  function signedPct(gain: number) {
    const v = Math.abs(gain) < 0.05 ? 0 : gain;
    if (v === 0) return "0.0%";
    return `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`;
  }

  function k(dps: number) {
    return `${Math.round(dps / 1000)}K`;
  }
</script>

{#if team && !upgrades}
  <p class="upgrades-none meta-sub">No pull upgrades simulated in this team.</p>
{:else if upgrades}
  <div class="upgrades">
    <div class="upgrades-head">
      <h3 class="upgrades-title">Upgrades in this team</h3>
      <p class="meta-sub">
        DPS gained over {k(upgrades.baseline.dps)}, pulling only for this
        character.
      </p>
    </div>
    {#each upgrades.tiers as tier (tier.cost)}
      {@const extra = tier.cost - upgrades.baseline.cost}
      <div class="tier">
        <span class="tier-cost">+{extra} {extra === 1 ? "copy" : "copies"}</span
        >
        <ul>
          {#each tier.rows as row (row.id)}
            <li
              class:hers={row.hers}
              class:no-gain={row.gain < MEANINGFUL_GAIN}
            >
              <span class="changes group relative">
                <HoverTooltip class="max-w-72" label="Simulated setup">
                  <div class="tip-detail-text font-semibold">
                    Simulated setup
                  </div>
                  <div class="tip-detail-text tip-detail-text--small mt-1">
                    {row.label}
                  </div>
                </HoverTooltip>
                {#each changesByCharacter(row.steps) as change (change.character)}
                  {@const character = goodKeyMap.get(change.character)}
                  <span
                    class="change"
                    class:mine={change.character === goodKey}
                  >
                    <span class="face">
                      {#if character}
                        <CharacterIcon
                          {character}
                          iconStyle="enka"
                          loading="lazy"
                        />
                      {/if}
                    </span>
                    <span class="change-text">
                      {character?.name ?? change.character}
                      {#if change.cons != null}<b>C{change.cons}</b>{/if}
                      {#if change.weapon}
                        <span class="change-weapon">
                          <WeaponIcon
                            weaponKey={change.weapon.key}
                            alt=""
                            class="h-full w-full object-contain"
                          />
                        </span>
                        <span class="sr-only"
                          ><WeaponName weaponKey={change.weapon.key} /></span
                        >
                      {/if}
                    </span>
                  </span>
                {/each}
              </span>
              <b class="row-gain">{signedPct(row.gain)}</b>
              <span class="row-bar">
                {#if row.gain >= MEANINGFUL_GAIN}
                  <span style="width: {Math.max(2, (row.gain / top) * 100)}%"
                  ></span>
                {/if}
              </span>
            </li>
          {/each}
        </ul>
      </div>
    {/each}
  </div>
{/if}

<style>
  .upgrades {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    grid-column: 1 / -1;
  }

  .upgrades-none {
    grid-column: 1 / -1;
    margin: 0;
  }

  .upgrades-head {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .upgrades-head p {
    margin: 0;
  }

  .upgrades-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--foreground-mid);
  }

  .tier {
    display: grid;
    grid-template-columns: 4.5rem minmax(0, 1fr);
    gap: var(--space-3);
    align-items: start;
  }

  .tier-cost {
    padding-top: 0.45rem;
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--foreground-mid);
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  /* Line 1: who changes + the gain. Line 2: a bar for the gain. */
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.3rem var(--space-3);
    --tone: var(--data-2);
  }

  li.hers {
    --tone: var(--data-1);
  }

  .changes {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    min-width: 0;
  }

  .change {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.15rem 0.5rem 0.15rem 0.15rem;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.05);
  }

  .face {
    width: 1.6rem;
    height: 1.6rem;
    overflow: hidden;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.06);
  }

  .face :global(img) {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .change-text {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: var(--text-sm);
    color: var(--foreground-color);
    white-space: nowrap;
  }

  .change-text b {
    color: var(--foreground-color);
  }

  .change.mine .change-text b {
    color: var(--data-1);
  }

  /* No real gain: don't let the constellation tag read as a highlight either. */
  li.no-gain .change.mine .change-text b {
    color: var(--gain-flat);
  }

  .change-weapon {
    width: 1.35rem;
    height: 1.35rem;
    display: inline-block;
  }

  .row-gain {
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    color: var(--tone);
  }

  /* An upgrade that barely changes DPS in this team (under 2%, flat or worse,
     e.g. a constellation the rotation never triggers): grey number, no bar. */
  li.no-gain .row-gain {
    color: var(--gain-flat);
  }

  .row-bar {
    grid-column: 1 / -1;
    height: 0.25rem;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.06);
    overflow: hidden;
  }

  .row-bar > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--tone);
  }

  @media (max-width: 640px) {
    .tier {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.35rem;
    }
  }
</style>
