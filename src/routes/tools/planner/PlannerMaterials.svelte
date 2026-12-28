<script lang="ts">
  /** What the goals need, one kind at a time. Opens on today's domains. */
  import { useFarmDay } from "#lib/app/farm-day.svelte.js";
  import { amountsFrom } from "#lib/app/owned-materials.js";
  import { useOwnedMaterials } from "#lib/app/owned-materials.svelte.js";
  import { aggregateGoalCosts } from "#lib/planner/calculator-goals.js";
  import {
    allDone,
    materialDays,
    materialTabs,
    type MaterialTabId,
  } from "#lib/planner/material-cards.js";
  import {
    scopedGoals,
    shownGoal,
    type MaterialScope,
  } from "#lib/planner/material-scope.js";
  import { materialsLeft } from "#lib/planner/owned-materials.js";
  import { goalRowIcon } from "#lib/planner/goal-row.js";
  import { itineraryGoalLabel } from "#lib/planner/planner-itinerary.js";
  import {
    displayPreferences,
    setDisplayPreferences,
    shownEmotes,
  } from "#lib/stores/preferences.js";
  import { importPath } from "#lib/ui/nav-links.js";
  import Count from "#lib/ui/components/Count.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import SegmentedControl from "#lib/ui/components/SegmentedControl.svelte";
  import { CountMotion, moving } from "#lib/ui/count-motion.svelte.js";
  import type { CalculatorGoal } from "#lib/types/calculator-goals.js";
  import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";
  import CraftSwitch from "./CraftSwitch.svelte";
  import DoneMaterials from "./DoneMaterials.svelte";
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
  const amounts = useOwnedMaterials();
  let picked = $state.raw<{ id: MaterialTabId; for: MaterialScope }>();

  /** Totals would turn into what's left a moment later, so wait, but briefly. */
  let waited = $state(false);
  $effect(() => {
    const timer = setTimeout(() => (waited = true), 1000);
    return () => clearTimeout(timer);
  });
  let waiting = $derived(amounts.status === "loading" && !waited);

  let starred = $derived(goals.filter((goal) => goal.starred));
  let scoped = $derived(scopedGoals(scope, goals));
  let shown = $derived(shownGoal(scope, goals));
  let shownIcon = $derived(
    shown ? goalRowIcon(shown, catalog, $shownEmotes) : null,
  );
  let costs = $derived(aggregateGoalCosts(scoped, catalog));
  let owned = $derived(amounts.saved?.materials ?? null);
  let crafting = $derived(
    owned !== null && $displayPreferences.craftSpareMaterials,
  );
  /** Only the switch starts it, so a new import or another goal shows at once. */
  const motion = new CountMotion();
  /** Bars and checks turn blue with the switch. */
  const blue = moving(
    () => (crafting ? 100 : 0),
    () => motion,
    "color",
  );
  let tabs = $derived(
    materialTabs(
      costs,
      catalog,
      owned && materialsLeft(costs, owned, catalog, crafting),
    ),
  );
  /** A finished tab opens only if picked for these goals, not for others. */
  let tab = $derived(
    tabs.find(
      ({ id, cards }) =>
        id === picked?.id && (cards.length > 0 || picked.for === scope),
    ) ??
      tabs.find(({ cards }) => cards.length > 0) ??
      tabs[0],
  );
  let finished = $derived(allDone(tabs));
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

  function setCrafting(on: boolean) {
    // Crafting can finish a tab. The player stays on it. "All done" has none.
    if (tab && !finished) picked = { id: tab.id, for: scope };
    setDisplayPreferences({ craftSpareMaterials: on });
    motion.start();
  }
</script>

<section class="materials" style:--crafting="{blue.now}%">
  <div class="head">
    <div class="title">
      {#if shown && shownIcon}
        <img src={shownIcon} alt="" width="40" height="40" />
      {/if}
      <div class="title-text">
        <h2 class="section-title">
          {#if shown}
            <span class="shown-name">{itineraryGoalLabel(shown, catalog)}</span>
          {:else}
            <span>Materials</span>
          {/if}
          {#if finished}
            &nbsp;· all done
          {:else if total > 0 && !waiting}
            <span
              >&nbsp;· <Count value={total} {motion} />{owned
                ? " left"
                : ""}</span
            >
          {/if}
        </h2>
        {#if amounts.saved}
          <a class="text-link age" href={importPath}
            >Amounts {amountsFrom(amounts.saved.updatedAt).toLowerCase()}</a
          >
        {/if}
      </div>
    </div>
    {#if owned && tab && (!finished || crafting)}
      <div class="tool">
        <CraftSwitch on={crafting} onchange={setCrafting} />
      </div>
    {:else if amounts.status === "loaded" && !owned && tab}
      <a class="tool add" href={importPath}>Add your materials</a>
    {/if}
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

  {#if waiting}
    <LoadingState message="Loading your materials…" />
  {:else if finished}
    <DoneMaterials materials={finished} {motion} />
  {:else if tab}
    <MaterialTabBar
      {tabs}
      value={tab.id}
      {motion}
      onpick={(id) => (picked = { id, for: scope })}
    />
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
            <MaterialCards {cards} goals={scoped} {catalog} {motion} />
          </section>
        {/each}
      {:else if tab.cards.length > 0}
        {#key tab.id}
          <MaterialCards cards={tab.cards} goals={scoped} {catalog} {motion} />
        {/key}
      {/if}
      {#if tab.done.length > 0}
        {#key tab.id}
          <DoneMaterials materials={tab.done} {motion} />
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
    /* The same blue as the app planner. */
    --crafting-color: #7db8ff;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) 0.625rem;
  }

  .title {
    display: flex;
    /* Its full width first: the controls wrap before the title does. */
    flex: 1 1 auto;
    align-items: center;
    gap: 0.625rem;
    min-width: 0;
    min-height: 2.5rem;
  }

  .title-text {
    min-width: 0;
  }

  .section-title {
    display: flex;
    align-items: center;
    min-width: 0;
    white-space: nowrap;
  }

  .age {
    color: var(--foreground-mid);
    font-size: var(--text-xs);
  }

  .add {
    display: grid;
    place-items: center;
    min-height: 2.25rem;
    padding: 0 0.875rem;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    font-size: var(--text-sm);
    font-weight: 600;
    white-space: nowrap;
    transition: var(--control-transition);
  }

  .add:hover {
    background: var(--control-fill-hover);
  }

  .title img {
    flex: none;
    width: 2.5rem;
    height: 2.5rem;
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

  @media (max-width: 800px) {
    /* Under the title and the goal switch, across the page. */
    .tool {
      order: 1;
      width: 100%;
    }

    .add {
      min-height: 2.75rem;
    }

    .age {
      display: inline-block;
      padding-block: 0.4rem;
    }
  }
</style>
