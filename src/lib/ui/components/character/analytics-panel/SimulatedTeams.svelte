<script lang="ts">
  /**
   * The character's simulated teams, ranked at their baseline or at one cost.
   * Each links to its team page. Loads `/api/investment` when first shown.
   */
  import { resolve } from "$app/paths";
  import { getInvestmentCached, loadInvestment } from "#lib/app/investment.js";
  import {
    dimmedKeysFromGoodKeys,
    handBuilds,
    simBasesForCharacter,
    topSimTeamsForCharacter,
    type SimBasis,
  } from "#lib/boards/character-teams.js";
  import { charactersOwned } from "#lib/stores/roster.js";
  import type { InvestmentFile } from "#lib/types/investment.js";
  import Button from "#lib/ui/components/Button.svelte";
  import CharacterPortraitCard from "#lib/ui/components/CharacterPortraitCard.svelte";
  import CostPopover from "#lib/ui/components/CostPopover.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import SegmentedControl from "#lib/ui/components/SegmentedControl.svelte";
  import WeaponBadge from "#lib/ui/components/WeaponBadge.svelte";
  import { buildGoodKeyMap, ownedGoodKeys } from "#lib/utils.js";

  let {
    goodKey,
    characterName,
    basis = $bindable(),
  }: {
    goodKey: string;
    characterName: string;
    basis: SimBasis;
  } = $props();

  let investment = $state.raw<InvestmentFile | null>(getInvestmentCached());
  let failed = $state(false);

  async function load() {
    failed = false;
    try {
      investment = await loadInvestment();
    } catch (error) {
      console.error("[simulated-teams] load failed:", error);
      failed = true;
    }
  }

  $effect(() => {
    if (!investment) void load();
  });

  let goodKeyMap = $derived(buildGoodKeyMap($charactersOwned));
  let ownedKeys = $derived(ownedGoodKeys($charactersOwned));

  let bases = $derived(simBasesForCharacter(investment?.teams ?? [], goodKey));
  /** The pick carries over between characters; this one may lack that cost. */
  let shownBasis = $derived(bases.includes(basis) ? basis : "baseline");
  let options = $derived(
    bases.map((value) => ({
      value,
      label: value === "baseline" ? "Baseline" : value,
    })),
  );
  let rows = $derived(
    topSimTeamsForCharacter(investment?.teams ?? [], goodKey, shownBasis),
  );

  const thousands = (dps: number) => `${Math.round(dps / 1000)}K`;
</script>

{#if failed}
  <EmptyState message="Could not load simulated teams right now.">
    {#snippet action()}
      <Button variant="secondary" onclick={load}>Try again</Button>
    {/snippet}
  </EmptyState>
{:else if !investment}
  <LoadingState variant="pulse" message="Loading simulated teams…" />
{:else if rows.length === 0}
  <EmptyState message="No simulated teams with {characterName} yet." />
{:else}
  {#if options.length > 1}
    <div class="sim-cost">
      <CostPopover label="Cost" />
      <SegmentedControl
        {options}
        bind:value={() => shownBasis, (next) => (basis = next)}
        aria-label="Cost"
      />
    </div>
  {/if}

  <ol class="sim-teams">
    {#each rows as { team, sim, dps } (team.team_key)}
      {@const builds = handBuilds(team, sim)}
      {@const dimmed = dimmedKeysFromGoodKeys(
        team.characters,
        ownedKeys,
        goodKeyMap,
      )}
      <li>
        <a
          class="sim-team"
          href={resolve(`teams/${team.team_key}`)}
          aria-label="{team.characters
            .map((key) => goodKeyMap.get(key)?.name ?? key)
            .join(', ')}: {thousands(dps)} DPS"
        >
          <span class="sim-cards">
            {#each team.characters as key, i (key)}
              {@const member = goodKeyMap.get(key)}
              {@const build = builds[i]}
              <CharacterPortraitCard
                character={member}
                tintBackground
                dimmed={dimmed.has(member?.name_id ?? "")}
                class="sim-card"
              >
                {#snippet badge()}
                  {#if build}
                    <WeaponBadge
                      weaponKey={build.weaponKey}
                      refinement={build.weaponRefinement}
                    />
                  {/if}
                {/snippet}
                {#snippet meta()}
                  <div class="meta-name">{member?.name ?? key}</div>
                  {#if build}<div class="meta-build">C{build.cons}</div>{/if}
                {/snippet}
              </CharacterPortraitCard>
            {/each}
          </span>
          <span class="sim-foot">
            <span class="sim-dps">{thousands(dps)}</span>
            <span class="sim-unit">DPS</span>
            <span class="sim-bar" aria-hidden="true"
              ><span style="width: {(dps / rows[0].dps) * 100}%"></span></span
            >
            <!-- Baselines differ in cost; a picked cost is already shown. -->
            {#if shownBasis === "baseline"}
              <span class="sim-unit">{sim.cost} cost</span>
            {/if}
          </span>
        </a>
      </li>
    {/each}
  </ol>
{/if}

<style>
  .sim-cost {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
  }

  .sim-teams {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 18.5rem), 1fr));
    gap: var(--space-5) var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .sim-team {
    display: block;
    border-radius: var(--radius-md);
    color: var(--foreground-color);
    text-decoration: none;
  }

  .sim-team:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  .sim-cards {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 3px;
  }

  /* Four cards read as one strip: only the outer corners are round. */
  .sim-cards :global(.sim-card) {
    border-radius: 0;
  }

  /* The cards are small here; the shared 28% badge would be unreadable. */
  .sim-cards :global(.weapon) {
    width: 40%;
  }

  .sim-cards :global(.sim-card:first-child) {
    border-radius: var(--radius-md) 0 0 var(--radius-md);
  }

  .sim-cards :global(.sim-card:last-child) {
    border-radius: 0 var(--radius-md) var(--radius-md) 0;
  }

  .sim-foot {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    margin-top: var(--space-2);
  }

  .sim-dps {
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .sim-unit {
    color: var(--foreground-mid);
    font-size: var(--text-xs);
    white-space: nowrap;
  }

  .sim-bar {
    flex: 1;
    align-self: center;
    height: 5px;
    border-radius: var(--radius-pill);
    background: var(--control-fill);
    overflow: hidden;
  }

  .sim-bar > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--data-1);
  }

  .sim-team:hover .sim-dps {
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }
</style>
