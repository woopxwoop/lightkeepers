<script lang="ts">
  /** What the goals need, one kind at a time. Opens on today's domains. */
  import { useFarmDay } from "#lib/app/farm-day.svelte.js";
  import { aggregateGoalCosts } from "#lib/planner/calculator-goals.js";
  import {
    materialDays,
    materialTabs,
    type MaterialTabId,
  } from "#lib/planner/material-cards.js";
  import {
    scopedGoals,
    shownGoal,
    type MaterialScope,
  } from "#lib/planner/material-scope.js";
  import { goalRowIcon } from "#lib/planner/goal-row.js";
  import { itineraryGoalLabel } from "#lib/planner/planner-itinerary.js";
  import { shownEmotes } from "#lib/stores/preferences.js";
  import SegmentedControl from "#lib/ui/components/SegmentedControl.svelte";
  import type { CalculatorGoal } from "#lib/types/calculator-goals.js";
  import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";
  import MaterialCards from "./MaterialCards.svelte";
  import MaterialTabBar from "./MaterialTabBar.svelte";

  let {
    goals,
    catalog,
    narrow,
    scope = $bindable(),
  }: {
    /** Every goal that isn't staged for removal. */
    goals: CalculatorGoal[];
    catalog: UpgradeCostsCatalog;
    narrow: boolean;
    scope: MaterialScope;
  } = $props();

  const farmDay = useFarmDay();
  let picked = $state<MaterialTabId>("domain");

  let starred = $derived(goals.filter((goal) => goal.starred));
  let scoped = $derived(scopedGoals(scope, goals));
  let shown = $derived(shownGoal(scope, goals));
  let shownIcon = $derived(
    shown ? goalRowIcon(shown, catalog, $shownEmotes) : null,
  );
  let costs = $derived(aggregateGoalCosts(scoped, catalog));
  let tabs = $derived(materialTabs(costs, catalog));
  /** A tab leaves when nothing in it is needed, so fall back to the first. */
  let tab = $derived(tabs.find(({ id }) => id === picked) ?? tabs[0]);
  let total = $derived(tabs.reduce((sum, { count }) => sum + (count ?? 0), 0));
  /** Neither is lit while one goal shows; either one leaves it. */
  let scopes = $derived<{ value: "all" | "starred" | "goal"; label: string }[]>(
    [
      { value: "all" as const, label: narrow ? "All" : `All ${goals.length}` },
      {
        value: "starred" as const,
        label: narrow ? "Starred" : `Starred ${starred.length}`,
      },
    ],
  );
</script>

<section class="materials">
  <div class="head">
    <h2 class="section-title">
      {#if shown}
        {#if shownIcon}
          <img src={shownIcon} alt="" width="32" height="32" />
        {/if}
        <span class="shown-name">{itineraryGoalLabel(shown, catalog)}</span>
      {:else}
        <span>Materials</span>
      {/if}
      {#if total > 0}&nbsp;· {total}{/if}
    </h2>
    <SegmentedControl
      options={scopes}
      bind:value={
        () => (shown ? "goal" : scope === "starred" ? "starred" : "all"),
        (value) => {
          if (value !== "goal") scope = value;
        }
      }
      aria-label="Goals to count"
    />
  </div>

  {#if tab}
    <MaterialTabBar {tabs} value={tab.id} onpick={(id) => (picked = id)} />
    <div
      role="tabpanel"
      class="panel"
      id="tabpanel-{tab.id}"
      aria-labelledby="tab-{tab.id}"
    >
      {#if tab.id === "domain"}
        {#each materialDays(tab.cards, farmDay.today) as { day, today, cards } (day)}
          <section class="day">
            <h3>{today ? `Open today · ${day}` : day}</h3>
            <MaterialCards {cards} goals={scoped} {costs} {catalog} />
          </section>
        {/each}
      {:else}
        {#key tab.id}
          <MaterialCards cards={tab.cards} goals={scoped} {costs} {catalog} />
        {/key}
      {/if}
    </div>
  {:else}
    <p class="nothing">
      {scope === "starred" && starred.length === 0
        ? "Star a goal to see it here."
        : shown
          ? "Nothing to farm for this goal."
          : "Nothing to farm for these goals."}
    </p>
  {/if}
</section>

<style>
  .materials {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-3);
  }

  .section-title {
    display: flex;
    align-items: center;
    min-width: 0;
    min-height: 2rem;
  }

  .section-title img {
    flex: none;
    width: 2rem;
    height: 2rem;
    margin-right: 0.5rem;
    border-radius: var(--radius-sm);
    background: var(--surface-inset);
    object-fit: contain;
  }

  .shown-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .panel {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .day {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  h3 {
    font-size: var(--text-base);
  }

  .nothing {
    padding-block: var(--space-6);
    color: var(--foreground-mid);
    font-size: var(--text-base);
  }
</style>
