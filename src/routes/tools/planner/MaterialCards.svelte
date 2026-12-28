<script lang="ts">
  /** Where to go, what it gives and how many. Opening a card shows for whom. */
  import { slide } from "svelte/transition";
  import { prefersReducedMotion } from "svelte/motion";
  import { assetUrl } from "#lib/asset-urls.js";
  import { goalRowIcon } from "#lib/planner/goal-row.js";
  import { cardGoals, type MaterialCard } from "#lib/planner/material-cards.js";
  import { formatCount } from "#lib/planner/planner-cost-view.js";
  import { itineraryGoalLabel } from "#lib/planner/planner-itinerary.js";
  import { shownEmotes } from "#lib/stores/preferences.js";
  import type { CalculatorGoal } from "#lib/types/calculator-goals.js";
  import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";

  let {
    cards,
    goals,
    catalog,
    crafting = false,
  }: {
    cards: MaterialCard[];
    goals: CalculatorGoal[];
    catalog: UpgradeCostsCatalog;
    /** The amounts are what crafting would leave, so the bars turn blue. */
    crafting?: boolean;
  } = $props();

  let opened = $state<string | null>(null);

  function hide(event: Event) {
    (event.currentTarget as HTMLElement).style.visibility = "hidden";
  }
</script>

<div class="cards" class:crafting>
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
            {#if material.owned === null}
              <span class="unknown"
                ><strong>?</strong> / {formatCount(material.needed)}</span
              >
            {:else}
              <strong>{formatCount(material.left)}</strong>
              {#if material.owned !== undefined}
                <span class="bar" class:wide={material.needed >= 1e6}>
                  <span
                    class:some={material.owned > 0}
                    style:width="{(material.owned / material.needed) * 100}%"
                  ></span>
                </span>
              {/if}
            {/if}
          </span>
        {/each}
      </span>
    </button>
    {#if open}
      <div
        class="needs"
        id="needs-{card.key}"
        transition:slide={{ duration: prefersReducedMotion.current ? 0 : 180 }}
      >
        {#if card.openDays}
          <span class="open-days">{card.openDays}</span>
        {/if}
        <ul class="faces" aria-label="Goals that need {card.title}">
          {#each cardGoals(card, goals, catalog) as goal (goal.id)}
            {@const name = itineraryGoalLabel(goal, catalog)}
            <li>
              <img
                src={goalRowIcon(goal, catalog, $shownEmotes)}
                alt={name}
                title={name}
                width="44"
                height="44"
              />
            </li>
          {/each}
        </ul>
      </div>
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

  .unknown {
    color: var(--foreground-mid);
    font-size: var(--text-base);
    line-height: 1.2;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    /* As tall as a count with its bar. */
    padding-bottom: calc(3px + 0.2rem);
  }

  .bar {
    display: block;
    width: 2.75rem;
    height: 3px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--foreground-color) 16%, transparent);
    overflow: hidden;
  }

  .bar.wide {
    width: 4.75rem;
  }

  .bar span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--foreground-color);
  }

  .bar .some {
    min-width: 4px;
  }

  .crafting .bar span {
    background: var(--crafting-color);
  }

  .needs {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    gap: 0.5rem 1rem;
    padding: 0.75rem 1rem;
    border-radius: var(--radius-lg);
    background: var(--surface-selected);
  }

  .open-days {
    flex: none;
    color: var(--foreground-mid);
    font-size: var(--text-sm);
  }

  .faces {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  .faces img {
    display: block;
    width: 2.75rem;
    height: 2.75rem;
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
      flex-direction: column;
      align-items: flex-start;
    }

    .faces img {
      width: 2.5rem;
      height: 2.5rem;
    }
  }
</style>
