<script lang="ts">
  /** Where to go, what it gives and how many. Opening a card shows for whom. */
  import { slide } from "svelte/transition";
  import { prefersReducedMotion } from "svelte/motion";
  import { assetUrl } from "#lib/asset-urls.js";
  import { goalRowIcon } from "#lib/planner/goal-row.js";
  import { cardNeeds, type MaterialCard } from "#lib/planner/material-cards.js";
  import { formatCount } from "#lib/planner/planner-cost-view.js";
  import { itineraryGoalLabel } from "#lib/planner/planner-itinerary.js";
  import { shownEmotes } from "#lib/stores/preferences.js";
  import type {
    AggregatedUpgradeCosts,
    CalculatorGoal,
  } from "#lib/types/calculator-goals.js";
  import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";

  let {
    cards,
    goals,
    costs,
    catalog,
  }: {
    cards: MaterialCard[];
    goals: CalculatorGoal[];
    costs: AggregatedUpgradeCosts;
    catalog: UpgradeCostsCatalog;
  } = $props();

  let opened = $state<string | null>(null);

  function hide(event: Event) {
    (event.currentTarget as HTMLElement).style.visibility = "hidden";
  }
</script>

<div class="cards">
  {#each cards as card (card.key)}
    {@const open = opened === card.key}
    <button
      type="button"
      class="card"
      aria-expanded={open}
      aria-controls={open ? `needs-${card.key}` : undefined}
      onclick={() => (opened = open ? null : card.key)}
    >
      <span class="place">
        {#if card.art}
          <img
            class="art"
            src={assetUrl(card.art)}
            alt=""
            width="72"
            height="72"
            loading="lazy"
            onerror={hide}
          />
        {/if}
        <span class="names">
          <strong>{card.title}</strong>
          {#if card.series}<span class="series">{card.series}</span>{/if}
        </span>
      </span>
      <span class="amounts">
        {#each card.materials as material (material.id)}
          <span class="amount" title={material.name}>
            <img
              src={assetUrl(material.icon)}
              alt={material.name}
              width="56"
              height="56"
              loading="lazy"
              onerror={hide}
            />
            <strong>{formatCount(material.needed)}</strong>
          </span>
        {/each}
      </span>
    </button>
    {#if open}
      <ul
        class="needs"
        id="needs-{card.key}"
        transition:slide={{ duration: prefersReducedMotion.current ? 0 : 180 }}
      >
        {#if card.openDays}
          <li class="open-days">{card.openDays}</li>
        {/if}
        {#each cardNeeds(card, goals, costs, catalog) as need (need.key)}
          <li>
            <strong>{need.name}</strong>
            <span class="faces">
              {#each need.goals as goal (goal.id)}
                {@const name = itineraryGoalLabel(goal, catalog)}
                <img
                  src={goalRowIcon(goal, catalog, $shownEmotes)}
                  alt={name}
                  title={name}
                  width="38"
                  height="38"
                />
              {/each}
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  {/each}
</div>

<style>
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 21rem), 1fr));
    /* Lets the next card fill the gap an open card leaves beside it. */
    grid-auto-flow: dense;
    gap: 0.625rem;
  }

  .card {
    display: flex;
    /* Three ranks and a portrait don't fit beside a name on a phone. */
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem 0.75rem;
    min-width: 0;
    min-height: 6.5rem;
    padding: 0.625rem 0.75rem 0.625rem 1rem;
    border-radius: var(--radius-lg);
    background: var(--background-mid);
    text-align: left;
    transition: var(--control-transition);
  }

  .card:has(.art) {
    padding-left: 0.625rem;
  }

  .card:hover {
    background: var(--surface-inset);
  }

  .card[aria-expanded="true"] {
    background: var(--surface-selected);
    outline: 2px solid var(--foreground-color);
    outline-offset: -2px;
  }

  .place {
    display: flex;
    flex: 1 1 6rem;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
  }

  .place:has(.art) {
    flex-basis: 10.5rem;
  }

  .art {
    flex: none;
    width: 4.5rem;
    height: 4.5rem;
    border-radius: var(--radius-md);
    object-fit: contain;
  }

  .names {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  strong {
    font-weight: 600;
  }

  .names strong {
    display: block;
    font-size: var(--text-base);
    line-height: 1.3;
  }

  .series {
    color: var(--foreground-mid);
    font-size: var(--text-sm);
  }

  .amounts {
    display: flex;
    flex: none;
    gap: 0.25rem;
  }

  .amount {
    display: grid;
    justify-items: center;
    gap: 0.2rem;
    min-width: 3.875rem;
  }

  .amount img {
    width: 3.5rem;
    height: 3.5rem;
    object-fit: contain;
  }

  .amount strong {
    font-size: var(--text-base);
    font-weight: 700;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
  }

  .needs {
    grid-column: 1 / -1;
    padding: 0.375rem 1.125rem;
    border-radius: var(--radius-lg);
    background: var(--surface-selected);
  }

  .needs li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding-block: 0.5rem;
    font-size: var(--text-md);
  }

  .needs .open-days {
    color: var(--foreground-mid);
    font-size: var(--text-sm);
  }

  .needs li strong {
    flex: 1 0 5.5rem;
  }

  .needs li + li {
    border-top: 1px solid var(--board-border-subtle);
  }

  .faces {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.3rem;
  }

  .faces img {
    width: 2.375rem;
    height: 2.375rem;
    border-radius: var(--radius-md);
    background: var(--background-mid);
    object-fit: contain;
  }

  @media (max-width: 800px) {
    .cards {
      gap: 0.5rem;
    }

    .art {
      width: 3.25rem;
      height: 3.25rem;
    }

    .place:has(.art) {
      flex-basis: 9.5rem;
    }

    .amount img {
      width: 2.875rem;
      height: 2.875rem;
    }

    .needs {
      padding-inline: 0.875rem;
    }

    .faces img {
      width: 2rem;
      height: 2rem;
    }
  }
</style>
