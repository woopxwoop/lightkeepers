<script lang="ts">
  /** Slot or weapon-type buttons with counts, plus the not-equipped switch. */
  export type FilterOption = {
    /** Null shows everything. */
    value: string | null;
    label: string;
    count: number;
    icon?: string;
  };

  let {
    options,
    value,
    spareOnly,
    onpick,
    onspare,
  }: {
    options: FilterOption[];
    value: string | null;
    spareOnly: boolean;
    onpick: (value: string | null) => void;
    onspare: () => void;
  } = $props();
</script>

<div class="filters">
  <div class="group" role="group" aria-label="Show">
    {#each options as option (option.value)}
      <button
        type="button"
        class="filter"
        aria-label="{option.label}, {option.count}"
        aria-pressed={value === option.value}
        onclick={() => onpick(option.value)}
      >
        {#if option.icon}
          <img class="filter-icon" src={option.icon} alt="" />
        {/if}
        <span class:has-icon={!!option.icon}>{option.label}</span>
        <span class="count" class:has-icon={!!option.icon}>{option.count}</span>
      </button>
    {/each}
  </div>
  <button
    type="button"
    class="filter"
    aria-pressed={spareOnly}
    onclick={onspare}
  >
    Not equipped
  </button>
</div>

<style>
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
  }

  .group {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    min-width: 0;
  }

  .filter {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-height: 2.6rem;
    padding: 0 0.85rem;
    border: 0;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    color: var(--foreground-color);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
    white-space: nowrap;
    transition: var(--control-transition);
  }

  .filter:hover {
    background: var(--control-fill-hover);
  }

  /* ADR-0012: selected = cream fill, dark text. */
  .filter[aria-pressed="true"] {
    background: var(--foreground-color);
    color: var(--background-color);
  }

  .filter-icon {
    width: 1rem;
    height: 1rem;
    object-fit: contain;
    filter: brightness(0) invert(1);
  }

  .filter[aria-pressed="true"] .filter-icon {
    filter: brightness(0);
  }

  .count {
    font-variant-numeric: tabular-nums;
    opacity: 0.75;
  }

  @media (max-width: 640px) {
    .group {
      flex: 1 1 100%;
    }

    .filter {
      min-height: 2.75rem;
    }

    /* Slots have icons, so all six fit one row. */
    .group:has(.filter-icon) {
      display: grid;
      grid-template-columns: 1.4fr repeat(5, minmax(0, 1fr));
    }

    .group:has(.filter-icon) .filter {
      padding: 0;
    }

    .has-icon {
      display: none;
    }

    .filter-icon {
      width: 1.25rem;
      height: 1.25rem;
    }
  }
</style>
