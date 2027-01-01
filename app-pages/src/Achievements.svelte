<script lang="ts">
  import { filter } from "./achievements.ts";
  import { feats } from "./feats.svelte.ts";
  import { goals } from "./goals.svelte.ts";
  import { fallback } from "./image.ts";
  import { iconOf } from "./live.ts";

  const PRIMOGEM = "https://api.lightkeepers.moe/genshin/ui/UI_ItemIcon_201.webp";
  const PAGE = 80;
  const SHOWS = [
    { id: "todo", label: "To do" },
    { id: "finished", label: "Done" },
  ] as const;

  let search = $state("");
  let show = $state<"todo" | "finished">("todo");
  /** Null for all of them. */
  let picked = $state<number | null>(null);
  let list = $state<HTMLElement>();

  let { data, loading, failed } = $derived(feats.state);
  let offline = $derived(failed || goals.offline || goals.outdated);
  let all = $derived(data?.achievements ?? null);
  let icons = $derived(new Map(all?.categories.map(({ id, icon }) => [id, icon])));
  let category = $derived(all?.categories.find(({ id }) => id === picked) ?? null);
  let counts = $derived(category ?? all ?? { done: 0, total: 0 });
  let rows = $derived(all ? filter(all[show], category?.id ?? null, search) : []);

  /** Rows on the page so far. All of them, over a thousand, would be slow. */
  let shown = $derived.by(() => {
    void [show, picked, search];
    return PAGE;
  });

  const count = (n: number) => n.toLocaleString("en-US");
  const date = (seconds: number) =>
    new Date(seconds * 1000).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

  function again() {
    void feats.load();
    goals.refresh();
  }

  function more({ currentTarget: at }: Event & { currentTarget: HTMLElement }) {
    if (at.scrollHeight - at.scrollTop < 3 * at.clientHeight && shown < rows.length) shown += PAGE;
  }

  // Another list starts at its top. A refresh of the same one stays put.
  $effect(() => {
    void [show, picked, search];
    if (list) list.scrollTop = 0;
  });
</script>

{#snippet bar(part: number)}
  <span class="bar"><span style:width="{part * 100}%"></span></span>
{/snippet}

{#snippet choice(id: number | null, name: string, icon: string | null, done: number, total: number)}
  <button
    class={["category", { complete: done === total }]}
    aria-pressed={id === (category?.id ?? null)}
    onclick={() => (picked = id)}
  >
    {#if id !== null}
      <img src={iconOf(icon)} alt="" draggable="false" loading="lazy" onerror={fallback} />
    {/if}
    <span class="name">{name}</span>
    <span class="count">{count(done)}/{count(total)}</span>
    {@render bar(done / total)}
  </button>
{/snippet}

{#if !data}
  <div class="alone">
    {#if goals.outdated}
      <h1>{goals.offlineMessage}</h1>
    {:else if failed && !loading}
      <h1>Couldn't reach Lightkeepers</h1>
      <p>Check your internet connection, or try again in a minute.</p>
      <button class="primary" onclick={again}>Try again</button>
    {:else}
      <p role="status">Loading your achievements...</p>
    {/if}
  </div>
{:else if !all}
  <div class="alone">
    <h1>Log in to Genshin</h1>
    <p>Your achievements show here after you enter the game.</p>
    {#if offline}<p role="status">{goals.offlineMessage}</p>{/if}
  </div>
{:else}
  <div class="head">
    <h1 class="sr-only">Achievements</h1>
    <input type="search" placeholder="Search" aria-label="Search achievements" bind:value={search} />
    <div class="shows" role="group" aria-label="Show">
      {#each SHOWS as { id, label } (id)}
        <button aria-pressed={show === id} onclick={() => (show = id)}>
          {label} <span>{count(id === "finished" ? counts.done : counts.total - counts.done)}</span>
        </button>
      {/each}
    </div>
    <p class="note" role="status">
      {#if offline}
        {goals.offlineMessage}
      {:else}
        <img src={PRIMOGEM} alt="Primogems" draggable="false" onerror={fallback} />
        {count(all.primogemsLeft)} left
      {/if}
    </p>
  </div>

  <div class="body">
    <div class="categories" role="group" aria-label="Categories">
      {@render choice(null, "All", null, all.done, all.total)}
      {#each all.categories as { id, name, icon, done, total } (id)}
        {@render choice(id, name, icon, done, total)}
      {/each}
    </div>
    <!-- Not a ul: the app styles its list items as steps. -->
    <div
      class="rows"
      role="list"
      aria-label={category?.name ?? "All"}
      bind:this={list}
      onscroll={more}
    >
      {#each rows.slice(0, shown) as row (row.id)}
        <div class="row" role="listitem">
          {#if !category}
            <img
              src={iconOf(icons.get(row.category) ?? null)}
              alt=""
              draggable="false"
              loading="lazy"
              onerror={fallback}
            />
          {/if}
          <div class="text">
            <h2>
              {row.name}
              {#if row.tiers.total > 1}
                <span class="tiers" role="img" aria-label="{row.tiers.done} of {row.tiers.total} done">
                  {#each { length: row.tiers.total }, i (i)}
                    <svg viewBox="0 0 24 24" class={{ lit: i < row.tiers.done }}>
                      <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z" />
                    </svg>
                  {/each}
                </span>
              {/if}
            </h2>
            <p>{row.description}</p>
          </div>
          <div class="state">
            {#if row.progress}
              {row.progress.label}
              {@render bar(row.progress.part)}
            {:else if row.finishedAt}
              {date(row.finishedAt)}
            {/if}
          </div>
          <span class="reward">
            {row.primogems}
            <img src={PRIMOGEM} alt="Primogems" draggable="false" loading="lazy" onerror={fallback} />
          </span>
        </div>
      {:else}
        <p class="none">
          {search.trim() ? "No achievements match." : show === "todo" ? "All done." : "None finished yet."}
        </p>
      {/each}
    </div>
  </div>
{/if}

<style>
  .alone {
    margin: auto;
    display: grid;
    justify-items: center;
    gap: 1rem;
    text-align: center;
    color: var(--foreground-color);
  }
  h1 {
    color: var(--display-color);
  }
  .alone h1 {
    font-size: 1.8571rem;
  }
  .alone p {
    color: var(--foreground-quiet);
  }
  .alone button {
    height: 3.1429rem;
    margin-top: 0.4286rem;
    padding: 0 1.4286rem;
    border-radius: 0.7143rem;
    font-size: 1rem;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 1.2857rem;
    min-height: 2.5714rem;
    color: var(--foreground-color);
  }
  input {
    width: 13.5714rem;
    height: 2.5714rem;
    padding: 0 0.8571rem;
    border-radius: 0.6429rem;
    background: var(--control-fill);
    font-size: 1rem;
    user-select: text;
  }
  input::placeholder {
    color: var(--foreground-quiet);
  }
  .shows {
    display: flex;
    gap: 0.1429rem;
  }
  .shows button {
    height: 2.5714rem;
    padding: 0 0.8571rem;
    border-radius: 0.6429rem;
    background: none;
    font-size: 1rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .shows span {
    margin-left: 0.2143rem;
    font-weight: 500;
    color: var(--foreground-quiet);
  }
  .shows button:hover {
    background: var(--control-fill);
  }
  .shows button[aria-pressed="true"] {
    background: var(--control-fill-hover);
  }
  .note {
    display: flex;
    align-items: center;
    gap: 0.4286rem;
    margin-left: auto;
    color: var(--foreground-quiet);
  }
  .note img {
    width: 1.7143rem;
    height: 1.7143rem;
  }
  .body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 21.4286rem minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: 1.7143rem;
    color: var(--foreground-color);
  }
  .categories,
  .rows {
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-thumb) transparent;
  }
  .categories {
    display: flex;
    flex-direction: column;
    gap: 0.2857rem;
    padding: 0.7143rem;
    border-radius: 1.1429rem;
    background: var(--surface-inset);
  }
  .category {
    flex: none;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.3571rem 0.7143rem;
    height: auto;
    padding: 0.5714rem 0.8571rem 0.5714rem 0.5714rem;
    border-radius: 0.7143rem;
    background: none;
    font-size: 1rem;
    font-weight: 600;
    line-height: 1.3;
    text-align: left;
  }
  .category:hover {
    background: var(--control-fill);
  }
  .category[aria-pressed="true"] {
    background: var(--control-fill-hover);
  }
  .category img {
    grid-row: 1 / 3;
    width: 2.8571rem;
    height: 2.8571rem;
    object-fit: contain;
  }
  .category .name {
    grid-column: 2;
  }
  .category .bar {
    grid-column: 2 / 4;
  }
  .count {
    font-size: 0.8571rem;
    font-weight: 500;
    color: var(--foreground-quiet);
  }
  /* All has no icon, so it starts at the edge. */
  .category:first-child {
    padding-left: 0.8571rem;
  }
  .category:first-child .name {
    grid-column: 1 / 3;
  }
  .category:first-child .bar {
    grid-column: 1 / 4;
  }
  .complete:not([aria-pressed="true"]) {
    opacity: 0.6;
  }
  .bar {
    display: block;
    width: 100%;
    height: 0.2143rem;
    border-radius: 1rem;
    overflow: hidden;
    background: var(--control-fill-hover);
  }
  .bar span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--display-color);
  }
  .rows {
    /* Else the page follows an item that a refresh moved. */
    overflow-anchor: none;
    padding-right: 0.8571rem;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 1.1429rem;
    padding: 0.8571rem 0;
  }
  .row + .row {
    border-top: 1px solid var(--board-border-subtle);
  }
  .row > img {
    flex: none;
    width: 2.8571rem;
    height: 2.8571rem;
    object-fit: contain;
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  h2 {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 0.5714rem;
    margin: 0;
    font-size: 1.0714rem;
    font-weight: 600;
    line-height: 1.35;
  }
  .text p {
    color: var(--foreground-quiet);
  }
  .tiers {
    display: inline-flex;
    gap: 0.1429rem;
  }
  .tiers svg {
    width: 1rem;
    color: var(--foreground-quiet);
  }
  .tiers .lit {
    color: var(--foreground-color);
    fill: currentColor;
  }
  .state {
    flex: 0 0 9.2857rem;
    display: grid;
    gap: 0.4286rem;
    font-size: 0.9286rem;
    text-align: right;
    color: var(--foreground-mid);
  }
  .reward {
    flex: 0 0 3.2143rem;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.2857rem;
    font-weight: 600;
  }
  .reward img {
    width: 1.5714rem;
    height: 1.5714rem;
  }
  .none {
    margin-top: 2.8571rem;
    text-align: center;
    color: var(--foreground-quiet);
  }
  @media (max-width: 860px) {
    .head {
      flex-wrap: wrap;
      gap: 0.7143rem 1.2857rem;
    }
    .body {
      grid-template-columns: 14rem minmax(0, 1fr);
      gap: 1rem;
    }
    .category {
      grid-template-columns: minmax(0, 1fr) auto;
      padding-left: 0.8571rem;
    }
    .category img {
      display: none;
    }
    .category .name,
    .category:first-child .name {
      grid-column: 1;
    }
    .category .bar,
    .category:first-child .bar {
      grid-column: 1 / 3;
    }
    .state {
      flex-basis: 6rem;
    }
  }
</style>
