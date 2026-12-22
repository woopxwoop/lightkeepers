<script lang="ts">
  import { assetUrl } from "#lib/asset-urls.js";
  import type { AchievementRow } from "#lib/roster/achievements-view.js";
  import IconStar from "#lib/ui/icons/IconStar.svelte";

  let {
    row,
    showCategory,
  }: {
    row: AchievementRow;
    /** Off when every row is in the one picked category. */
    showCategory: boolean;
  } = $props();

  let date = $derived(
    row.finishedAt === null
      ? ""
      : new Date(row.finishedAt * 1000).toLocaleDateString("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
        }),
  );
</script>

<li class="item">
  {#if showCategory}
    <img
      class="icon"
      src={assetUrl(row.category.icon)}
      alt=""
      width="48"
      height="48"
      loading="lazy"
    />
  {/if}
  <div class="text">
    <h2 class="name">
      {row.name}
      {#if row.tiers.total > 1}
        <span
          class="stars"
          role="img"
          aria-label="{row.tiers.done} of {row.tiers.total} done"
        >
          {#each { length: row.tiers.total }, i (i)}
            <IconStar size={14} filled={i < row.tiers.done} />
          {/each}
        </span>
      {/if}
    </h2>
    <p class="description">{row.description}</p>
    {#if showCategory}
      <p class="category">{row.category.name}</p>
    {/if}
  </div>
  {#if row.progress || date}
    <div class="state">
      <span>{row.progress?.label ?? date}</span>
      {#if row.progress}
        <span class="bar" style:--part={row.progress.part}></span>
      {/if}
    </div>
  {/if}
  <span class="reward">
    {row.primogems}
    <img
      src={assetUrl("UI_ItemIcon_201")}
      alt="Primogems"
      width="22"
      height="22"
      loading="lazy"
    />
  </span>
</li>

<style>
  .item {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: 0.8rem 0;
    border-top: var(--border-width) solid var(--board-border-subtle);
    font-variant-numeric: tabular-nums;
  }

  .icon {
    flex: none;
    align-self: flex-start;
  }

  .text {
    flex: 1;
    min-width: 0;
  }

  .name {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.15rem 0.6rem;
    font-family: var(--font-display);
    font-size: var(--text-base);
    font-weight: 600;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .stars {
    display: inline-flex;
    gap: 2px;
  }

  .description {
    margin-top: 0.15rem;
    color: var(--foreground-color);
    font-size: var(--text-md);
    text-wrap: pretty;
  }

  .category {
    margin-top: 0.15rem;
    color: color-mix(in srgb, var(--foreground-color) 65%, transparent);
    font-size: var(--text-xs);
  }

  .state {
    flex: 0 0 10rem;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    color: var(--foreground-color);
    font-size: var(--text-sm);
    text-align: right;
  }

  .bar {
    height: 4px;
    border-radius: var(--radius-pill);
    background: linear-gradient(currentColor, currentColor) 0 0 /
      calc(var(--part) * 100%) 100% no-repeat
      color-mix(in srgb, currentColor 16%, transparent);
  }

  .reward {
    flex: 0 0 3.25rem;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.3rem;
    font-size: var(--text-md);
    font-weight: 600;
  }

  /* Phones: progress or the date goes on its own line under the text. */
  @media (max-width: 639px) {
    .item {
      flex-wrap: wrap;
      gap: 0.5rem 0.75rem;
    }

    .text {
      flex-basis: 0;
    }

    .state {
      order: 1;
      flex: 0 0 100%;
      flex-direction: row-reverse;
      align-items: center;
      gap: 0.75rem;
    }

    .bar {
      flex: 1;
    }
  }
</style>
