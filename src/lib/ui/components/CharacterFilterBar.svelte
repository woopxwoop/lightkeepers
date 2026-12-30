<script lang="ts">
  import type { Snippet } from "svelte";
  import { slide } from "svelte/transition";
  import { ELEMENT_COLORS } from "#lib/characters/element-colors.js";
  import {
    CHARACTER_ELEMENTS,
    CHARACTER_WEAPON_TYPES,
    characterFiltersActive,
    toggleFilterSet,
    type CharacterSortKey,
    type OwnershipFilter,
  } from "#lib/characters/character-filter.js";
  import IconFilter from "#lib/ui/icons/IconFilter.svelte";
  import IconChevronDown from "#lib/ui/icons/IconChevronDown.svelte";
  import Select from "#lib/ui/components/Select.svelte";
  import { getElementIcon } from "#lib/utils.js";

  const SORT_OPTIONS = [
    { value: "name", label: "Alphabetical" },
    { value: "release_date", label: "Release Date" },
    { value: "game_id", label: "Game ID" },
  ] as const;

  let {
    search = $bindable(""),
    rarityFilter = $bindable(new Set<string>()),
    elementFilter = $bindable(new Set<string>()),
    weaponFilter = $bindable(new Set<string>()),
    ownershipFilter = $bindable("all" as OwnershipFilter),
    sortBy = $bindable("name" as CharacterSortKey),
    sortAsc = $bindable(true),
    filtersOpen = $bindable(false),
    showSearch = true,
    showSort = true,
    elementButtons = false,
    end,
    endBelow = false,
    class: className = "",
  }: {
    search?: string;
    rarityFilter?: Set<string>;
    elementFilter?: Set<string>;
    weaponFilter?: Set<string>;
    ownershipFilter?: OwnershipFilter;
    sortBy?: CharacterSortKey;
    sortAsc?: boolean;
    filtersOpen?: boolean;
    /** When false, omit the search field (pick modal keeps its own). */
    showSearch?: boolean;
    /** When false, omit sort controls. */
    showSort?: boolean;
    /** From 1024px, elements are buttons in the toolbar, not chips in the panel. */
    elementButtons?: boolean;
    /** The page's own controls: at the end of the toolbar's row. */
    end?: Snippet;
    /** Keep `end` on its own row at every width. */
    endBelow?: boolean;
    class?: string;
  } = $props();

  /** Elements aside: their own buttons light up. */
  let isFiltered = $derived(
    characterFiltersActive({
      rarity: rarityFilter,
      weapons: weaponFilter,
      ownership: ownershipFilter,
    }),
  );

  let hasElement = $derived(elementFilter.size > 0);

  function toggleOwnership(value: "owned" | "unowned") {
    ownershipFilter = ownershipFilter === value ? "all" : value;
  }
</script>

<div
  class="filter-bar {className}"
  class:element-buttons={elementButtons}
  class:end-beside={end && !endBelow}
>
  <div class="toolbar">
    {#if showSearch}
      <input
        type="search"
        placeholder="Search…"
        bind:value={search}
        class="search-input"
        aria-label="Search characters"
      />
    {/if}
    {#if elementButtons}
      <div class="elements" role="group" aria-label="Element">
        {#each CHARACTER_ELEMENTS as el (el)}
          <button
            type="button"
            class="control element-btn"
            style:--element-on={ELEMENT_COLORS[el]}
            style:--element-icon="url('{getElementIcon(el)}')"
            aria-pressed={elementFilter.has(el)}
            aria-label={el}
            title={el}
            onclick={() => (elementFilter = toggleFilterSet(elementFilter, el))}
            ><span class="element-icon"></span></button
          >
        {/each}
      </div>
    {/if}
    <button
      type="button"
      class="control tool-btn"
      class:active={filtersOpen ||
        isFiltered ||
        (hasElement && !elementButtons)}
      class:active-narrow={hasElement}
      onclick={() => (filtersOpen = !filtersOpen)}
      aria-expanded={filtersOpen}
    >
      <IconFilter size={14} />
      Filters
    </button>
    {#if showSort}
      <div class="sort-group">
        <Select
          options={[...SORT_OPTIONS]}
          bind:value={sortBy}
          trigger="Sort"
          aria-label="Sort by"
        />
        <button
          type="button"
          class="control tool-btn"
          onclick={() => (sortAsc = !sortAsc)}
          aria-label={sortAsc ? "Ascending" : "Descending"}
          title={sortAsc ? "Ascending" : "Descending"}
        >
          <span class="sort-chevron" class:chevron-flip={sortAsc}>
            <IconChevronDown size={12} strokeWidth={2.5} />
          </span>
        </button>
      </div>
    {/if}
  </div>

  {#if end && !endBelow}<div class="bar-end">{@render end()}</div>{/if}

  {#if filtersOpen}
    <div class="filters-panel" transition:slide={{ duration: 180 }}>
      <div class="chip-row element-chips">
        {#each CHARACTER_ELEMENTS as el}
          <button
            type="button"
            class="chip chip-element"
            class:chip-active={elementFilter.has(el)}
            style:--chip-on={ELEMENT_COLORS[el]}
            onclick={() => (elementFilter = toggleFilterSet(elementFilter, el))}
            >{el}</button
          >
        {/each}
      </div>
      <div class="chip-row">
        {#each CHARACTER_WEAPON_TYPES as wt}
          <button
            type="button"
            class="chip"
            class:chip-active={weaponFilter.has(wt)}
            onclick={() => (weaponFilter = toggleFilterSet(weaponFilter, wt))}
            >{wt}</button
          >
        {/each}
      </div>
      <div class="chip-row">
        <button
          type="button"
          class="chip"
          class:chip-active={rarityFilter.has("5")}
          onclick={() => (rarityFilter = toggleFilterSet(rarityFilter, "5"))}
          >5★</button
        >
        <button
          type="button"
          class="chip"
          class:chip-active={rarityFilter.has("4")}
          onclick={() => (rarityFilter = toggleFilterSet(rarityFilter, "4"))}
          >4★</button
        >
        <button
          type="button"
          class="chip"
          class:chip-active={ownershipFilter === "owned"}
          onclick={() => toggleOwnership("owned")}>Owned</button
        >
        <button
          type="button"
          class="chip"
          class:chip-active={ownershipFilter === "unowned"}
          onclick={() => toggleOwnership("unowned")}>Unowned</button
        >
      </div>
    </div>
  {/if}

  {#if end && endBelow}<div class="bar-end">{@render end()}</div>{/if}
</div>

<style>
  .filter-bar {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  /* Wraps as one: the direction button means nothing away from Sort. */
  .sort-group {
    display: flex;
    gap: 0.5rem;
  }

  .search-input {
    flex: 1;
    min-width: 10rem;
  }

  /* Phone: search on its own row, the buttons together below it. */
  @media (max-width: 30rem) {
    .search-input {
      flex-basis: 100%;
    }
  }

  @media (max-width: 44rem) {
    .element-buttons .search-input {
      flex-basis: 100%;
    }
  }

  /* `end` joins the toolbar's last row, ahead of the open panel. */
  @media (max-width: 1023px) {
    .end-beside {
      flex-flow: row wrap;
      align-items: center;
      gap: 0.5rem;
    }

    .end-beside .toolbar,
    .end-beside .bar-end {
      display: contents;
    }

    .end-beside .filters-panel {
      order: 2;
      flex-basis: 100%;
    }
  }

  .tool-btn.active {
    background: var(--control-fill-hover);
  }

  /* The elements are in the panel here, so Filters lights up for them too. */
  @media (max-width: 1023px) {
    .tool-btn.active-narrow {
      background: var(--control-fill-hover);
    }
  }

  .elements {
    display: none;
    gap: 0.25rem;
  }

  .element-btn {
    width: var(--control-height);
    padding: 0;
  }

  .element-icon {
    width: 1.3rem;
    height: 1.3rem;
    background: var(--foreground-color);
    mask: var(--element-icon) center / contain no-repeat;
  }

  .element-btn[aria-pressed="true"],
  .element-btn[aria-pressed="true"]:hover:not(:disabled) {
    background: var(--element-on);
  }

  /* On its element's color, like the chips: that doesn't follow the theme. */
  .element-btn[aria-pressed="true"] .element-icon {
    background: #08080a;
  }

  /* `toolbarHasElements` in character-filter.ts is the same width. */
  @media (min-width: 1024px) {
    .element-buttons .elements {
      display: flex;
    }

    .element-buttons .element-chips {
      display: none;
    }

    .element-buttons .toolbar {
      flex-wrap: nowrap;
    }

    .element-buttons .search-input {
      flex: 0 1 15rem;
      min-width: 7rem;
    }

    .end-beside {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .end-beside .bar-end {
      grid-area: 1 / 2;
    }

    .end-beside .filters-panel {
      grid-column: 1 / -1;
    }
  }

  /* Turns (not snaps) between descending and ascending; same motion as
     Select's chevron. OS reduced-motion zeroes it via app.css. */
  .sort-chevron {
    display: inline-flex;
    transition: transform var(--motion-duration-slow) var(--motion-ease-out);
  }

  .chevron-flip {
    transform: rotate(180deg);
  }

  .filters-panel {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 0.75rem;
    border-radius: var(--radius-lg);
    background: var(--surface-raised);
  }

  .chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  /* Without the elements, what's left fits on one row. */
  @media (min-width: 1024px) {
    .element-buttons .filters-panel {
      flex-flow: row wrap;
      column-gap: 1.5rem;
    }
  }

  .chip {
    padding: 0.25rem 0.55rem;
    border-radius: var(--radius-sm);
    font-size: var(--text-xs);
    color: var(--foreground-mid);
    background: var(--control-fill);
    border: var(--border-width) solid transparent;
    cursor: pointer;
    transition: var(--control-transition);
  }

  .chip:hover {
    color: var(--foreground-color);
    background: var(--control-fill-hover);
  }

  /* ADR-0012: selected = cream fill (an element: its color), dark text. */
  .chip.chip-active {
    background: var(--chip-on, var(--display-color));
    color: var(--display-ink);
  }

  /* Element colors don't change with the player's colors, so their text doesn't. */
  .chip-element.chip-active {
    color: #08080a;
  }
</style>
