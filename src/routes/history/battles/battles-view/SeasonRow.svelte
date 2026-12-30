<script lang="ts">
  /** One season: its result, its main fights, and a button for the rest. */
  import type { Snippet } from "svelte";
  import { assetUrl } from "#lib/asset-urls.js";
  import type { SeasonSummary } from "#lib/boards/battle-history.js";
  import IconChevronDown from "#lib/ui/icons/IconChevronDown.svelte";
  import ResultText from "./ResultText.svelte";

  let {
    season,
    picture = null,
    moreLabel = null,
    main,
    more,
  }: {
    season: SeasonSummary;
    /** `UI_*` picture beside the title. */
    picture?: string | null;
    /** The button's text, or null when there is nothing more to show. */
    moreLabel?: string | null;
    main: Snippet;
    more: Snippet;
  } = $props();

  const id = $props.id();
  let open = $state(false);
  let pictureFailed = $state(false);
</script>

<section aria-labelledby="{id}-title">
  <div class="summary">
    {#if picture && !pictureFailed}
      <img
        src={assetUrl(picture)}
        alt=""
        loading="lazy"
        decoding="async"
        onerror={() => (pictureFailed = true)}
      />
    {/if}
    <div class="name">
      <h2 id="{id}-title">{season.shortTitle}</h2>
      {#if season.difficulty}<p>{season.difficulty}</p>{/if}
    </div>
    <div class="result">
      <ResultText result={season.result} small />
      {#if season.arcana}
        {@const { value, total, plus } = season.arcana}
        <p class="arcana">
          {value}{plus ? "+" : ""}{total ? ` / ${total}` : ""} Arcana
        </p>
      {/if}
    </div>
  </div>
  <div class="main">{@render main()}</div>
  {#if moreLabel}
    <button
      type="button"
      class="control"
      aria-expanded={open}
      aria-controls="{id}-more"
      onclick={() => (open = !open)}
    >
      {moreLabel}
      <IconChevronDown size={14} />
    </button>
    {#if open}
      <div class="more" id="{id}-more">{@render more()}</div>
    {/if}
  {/if}
</section>

<style>
  section {
    display: grid;
    gap: 0.9rem;
    padding: 1rem 0.875rem;
  }

  section + :global(section) {
    border-top: 1px solid rgb(255 255 255 / 0.1);
  }

  .summary {
    display: flex;
    align-items: center;
    gap: 0.7rem;
  }

  img {
    width: 5.25rem;
    aspect-ratio: 2;
    border-radius: var(--radius-md);
    object-fit: cover;
  }

  h2 {
    font-family: var(--font-display);
    font-size: var(--text-base);
    font-weight: 600;
    line-height: 1.35;
    color: var(--foreground-color);
  }

  .name p,
  .arcana {
    font-size: var(--text-sm);
    line-height: 1.5;
    color: var(--foreground-mid);
  }

  .result {
    --result-size: 1.375rem;
    margin-left: auto;
    text-align: right;
  }

  .arcana {
    margin-top: 0.2rem;
    font-weight: 600;
  }

  button {
    justify-self: start;
  }

  button :global(svg) {
    transition: transform 150ms;
  }

  button[aria-expanded="true"] {
    background: var(--control-fill-hover);
  }

  button[aria-expanded="true"] :global(svg) {
    transform: rotate(180deg);
  }

  .main,
  .more {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(17rem, 100%), 1fr));
    gap: 1rem 1.4rem;
    align-content: start;
    min-width: 0;
  }

  .more {
    padding-top: 1.1rem;
    border-top: 1px solid rgb(255 255 255 / 0.1);
  }

  @media (prefers-reduced-motion: reduce) {
    button :global(svg) {
      transition: none;
    }
  }

  /* Three fights side by side, with the season to their left. */
  @container (min-width: 56rem) {
    section {
      grid-template: auto 1fr / 8.5rem minmax(0, 1fr);
      gap: 0.75rem 1.4rem;
      padding: 1.1rem 1.25rem;
    }

    .summary {
      flex-direction: column;
      align-items: flex-start;
      gap: 0.4rem;
    }

    img {
      width: 100%;
    }

    .result {
      margin-left: 0;
      text-align: left;
    }

    button {
      align-self: start;
    }

    .main,
    .more {
      grid-column: 2;
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .main {
      grid-row: 1 / span 2;
    }

    .more {
      margin-top: 0.35rem;
    }
  }
</style>
