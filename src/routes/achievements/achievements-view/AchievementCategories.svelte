<script lang="ts">
  /** The category list beside the achievements on wide screens. */
  import { assetUrl } from "#lib/asset-urls.js";
  import type { AchievementGroup } from "#lib/roster/achievements-view.js";

  let {
    groups,
    selected,
    onpick,
  }: {
    groups: AchievementGroup[];
    /** Category id; null for all. */
    selected: number | null;
    onpick: (category: number | null) => void;
  } = $props();
</script>

<div class="categories" role="group" aria-label="Categories">
  {#each groups as { category, done, total } (category?.id ?? "all")}
    {@const id = category?.id ?? null}
    <button
      type="button"
      class="category"
      class:complete={done === total}
      class:all={!category}
      aria-pressed={selected === id}
      onclick={() => onpick(id)}
    >
      {#if category}
        <img src={assetUrl(category.icon)} alt="" width="44" height="44" />
      {/if}
      <span class="name">{category?.name ?? "All"}</span>
      <span class="count">
        {done.toLocaleString("en-US")} / {total.toLocaleString("en-US")}
      </span>
      <span class="bar" style:--part={done / total}></span>
    </button>
  {/each}
</div>

<style>
  /* Stays beside the list, below the fixed nav; scrolls on its own. */
  .categories {
    position: sticky;
    top: calc(var(--nav-height) + var(--space-4));
    max-height: calc(100dvh - var(--nav-height) - 2 * var(--space-4));
    overflow-y: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 0.6rem;
    border-radius: var(--radius-lg);
    background: var(--surface-raised);
  }

  .category {
    flex: none;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.35rem 0.75rem;
    padding: 0.5rem 0.75rem 0.5rem 0.6rem;
    border-radius: var(--radius-md);
    color: var(--foreground-color);
    font-size: var(--text-md);
    font-weight: 500;
    line-height: 1.3;
    text-align: left;
    transition: var(--control-transition);
  }

  .category:hover {
    background: var(--control-fill-hover);
  }

  img {
    grid-row: 1 / 3;
  }

  .name {
    grid-column: 2;
    align-self: end;
  }

  .count {
    grid-column: 3;
    align-self: end;
    color: var(--foreground-color);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }

  .bar {
    grid-column: 2 / 4;
    align-self: start;
    height: 3px;
    border-radius: var(--radius-pill);
    background: linear-gradient(currentColor, currentColor) 0 0 /
      calc(var(--part) * 100%) 100% no-repeat
      color-mix(in srgb, currentColor 16%, transparent);
  }

  /* No icon, so it starts at the edge. */
  .all .name {
    grid-column: 1 / 3;
  }

  .all .bar {
    grid-column: 1 / 4;
  }

  .complete:not([aria-pressed="true"]) {
    opacity: 0.6;
  }

  /* ADR-0012: selected = cream fill, dark text. */
  .category[aria-pressed="true"] {
    background: var(--foreground-color);
    color: var(--background-color);
  }

  .category[aria-pressed="true"] .count {
    color: inherit;
  }

  /* The icons are cream line art. */
  .category[aria-pressed="true"] img {
    filter: brightness(0);
  }
</style>
