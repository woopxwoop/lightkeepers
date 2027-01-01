<script lang="ts">
  import type { Snippet } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import Count from "#lib/ui/components/Count.svelte";
  import { moving, type CountMotion } from "#lib/ui/count-motion.svelte.js";
  import Face from "./Face.svelte";
  import Need from "./Need.svelte";
  import type { Section } from "./planner.ts";

  type Row = {
    id: string;
    name: string;
    icon: string;
    element: string | null;
    starred: boolean;
    /** What it raises, such as "Lv 80/90 → 90/90, 1/8/7 → 1/9/9". */
    summary: string;
  };

  let {
    rows,
    shown,
    sections,
    status,
    bar = false,
    left,
    empty,
    crafting = false,
    motion,
    oncraft,
    onshow,
    onstar,
    onadd,
    actions,
    editor,
    picker,
    problem = "",
  }: {
    rows: Row[];
    /** "starred", "all" or a goal's id. */
    shown: string;
    sections: Section[];
    status: string;
    /** In place of the status while the site can't be reached. */
    bar?: false | { title: string; problem: string; note: string; busy: boolean; again: () => void };
    /** How many materials are left, said after the status. */
    left?: number;
    /** Said when there is nothing to list. */
    empty: string;
    /** The counts are what crafting would leave. */
    crafting?: boolean;
    /** Started when the switch turns. */
    motion: CountMotion;
    /** Without it there is no switch. */
    oncraft?: (on: boolean) => void;
    onshow: (what: string) => void;
    /** Without it the stars only show. */
    onstar?: (id: string) => void;
    onadd?: () => void;
    actions?: Snippet;
    /** Replaces the summary and actions while open. */
    editor?: Snippet | false;
    /** Replaces the materials while choosing what to add. */
    picker?: Snippet | false;
    /** Why the last change failed. */
    problem?: string;
  } = $props();

  let one = $derived(rows.find(({ id }) => id === shown));
  let starred = $derived(rows.filter((row) => row.starred).length);
  /** Portraits that didn't load. Their cards show without one. */
  const failed = new SvelteSet<string>();
  /** From green to blue as the counts change to what crafting would leave. */
  const blue = moving(
    () => (crafting ? 100 : 0),
    () => motion,
    "color",
  );
</script>

{#snippet star()}
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z" />
  </svg>
{/snippet}

<div class="head">
  <h1 class="sr-only">Planner</h1>
  {#if bar}
    <div class="bar" role="status">
      <strong>{bar.title}</strong>
      {#if bar.problem}<p class="problem">{bar.problem}</p>{:else}<p>{bar.note}</p>{/if}
      <button disabled={bar.busy} onclick={bar.again}>Try again</button>
    </div>
  {:else if problem}<p role="alert" class="problem">{problem}</p>{:else}
    <p role="status">
      {status}{#if left !== undefined}{status && " / "}<Count
          value={left}
          {motion}
          unit={["material", "materials"]}
        /> left{/if}
    </p>
  {/if}
  {#if oncraft}
    <label class="craft">
      Craft spare materials
      <input
        type="checkbox"
        role="switch"
        checked={crafting}
        onchange={(event) => oncraft(event.currentTarget.checked)}
      />
    </label>
  {/if}
</div>

<div class="body" style:--blue="{blue.now}%">
  <div class="goals">
    <div class="goals-head">
      <h2>Goals</h2>
      {#if onadd}<button class="add" aria-pressed={!!picker} onclick={onadd}>Add a goal</button>{/if}
    </div>
    <div class="list" role="group" aria-label="Goals">
    <button class="all" aria-pressed={shown === "all"} onclick={() => onshow("all")}>
      All <span>{rows.length}</span>
    </button>
    <button class="all" aria-pressed={shown === "starred"} onclick={() => onshow("starred")}>
      Starred <span>{starred}</span>
    </button>
    <hr />
    {#each rows as row (row.id)}
      <div class={["goal", { on: row === one }]}>
        <button class="pick" aria-pressed={row === one} onclick={() => onshow(row.id)}>
          <Face icon={row.icon} element={row.element} />
          <span class="text">
            <span class="who">{row.name}</span>
            {#each row.summary.split(", ").filter(Boolean) as part (part)}
              <span class="what">{part}</span>
            {/each}
          </span>
        </button>
        {#if onstar}
          <button
            class="star"
            aria-pressed={row.starred}
            aria-label="Star {row.name}"
            title={row.starred ? "Unstar" : "Star"}
            onclick={() => onstar(row.id)}
          >
            {@render star()}
          </button>
        {:else if row.starred}
          <span class="star lit" role="img" aria-label="Starred">{@render star()}</span>
        {/if}
      </div>
    {/each}
    </div>
  </div>

  <div class="needs-list">
    {#if picker}
      {@render picker()}
    {:else}
    {#if one}
      <div class="chosen">
        <div class="line-up">
          <div class="text">
            <h2>{one.name}</h2>
            {#if !editor}<span class="what">{one.summary}</span>{/if}
          </div>
          {#if !editor}{@render actions?.()}{/if}
        </div>
        {#if editor}{@render editor()}{/if}
      </div>
    {/if}
    {#each sections as { title, cards } (title)}
      <section>
        <h2>{title}</h2>
        <div class="cards">
          {#each cards as card, i (i)}
            {@const art = card.art && !failed.has(card.art) ? card.art : null}
            <div class={["card", { shut: !card.open, pictured: art }]}>
              {#if art}
                <img class="art" src={art} alt="" draggable="false" onerror={() => failed.add(art)} />
              {/if}
              <div class="top">
                <h3 title={card.title}>{card.title}</h3>
                {#if card.note}
                  <span class={{ today: card.note === "Open today" }}>{card.note}</span>
                {/if}
              </div>
              <div class={["needs", { single: card.needs.length === 1 }]}>
                {#each card.needs as need, j (j)}
                  <Need {need} {motion} single={card.needs.length === 1} />
                {/each}
              </div>
            </div>
          {/each}
        </div>
      </section>
    {/each}
    {#if empty}<p class="none">{empty}</p>{/if}
    {/if}
  </div>
</div>

<style>
  /* In rem, which is 14px on the desktop and grows with the screen in the game. */
  .head {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 1.4286rem;
    min-height: 2.5714rem;
    color: var(--foreground-color);
  }
  .head p {
    color: var(--foreground-quiet);
  }
  .head .problem {
    color: var(--fix-strong);
  }
  .head:has(> .bar) {
    gap: 0.8571rem;
  }
  .bar {
    flex: 1;
    min-width: 0;
    min-height: 2.5714rem;
    display: flex;
    align-items: center;
    gap: 0.8571rem;
    padding: 0.2857rem 0.2857rem 0.2857rem 1rem;
    border-radius: 0.7143rem;
    background: var(--surface-selected);
  }
  .bar strong {
    flex: none;
    font-weight: 600;
  }
  .bar p {
    flex: 1;
    min-width: 0;
  }
  .bar button {
    flex: none;
    margin-left: auto;
    height: 2rem;
    padding: 0 0.8571rem;
    border-radius: 0.5rem;
    background: var(--control-fill-hover);
    font-size: 0.9286rem;
  }
  .bar button:hover:enabled {
    background: rgb(255 255 255 / 0.18);
  }
  .craft {
    display: flex;
    align-items: center;
    gap: 0.7143rem;
    height: 2.5714rem;
    padding: 0 0.7143rem 0 1rem;
    border-radius: 0.7143rem;
    background: var(--control-fill);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }
  .craft:hover {
    background: var(--control-fill-hover);
  }
  .craft input:checked {
    background: #7db8ff;
  }
  .body {
    /* Blue all over while crafting, so it's clear these aren't the counts in the bag. */
    --done: color-mix(in srgb, #7db8ff var(--blue), var(--gain-strong));
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 21.4286rem minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: 1.7143rem;
    color: var(--foreground-color);
  }
  button,
  .line-up :global(button) {
    border-radius: 0.7143rem;
    background: var(--control-fill);
    font-size: 1rem;
    font-weight: 600;
  }
  button:hover,
  .line-up :global(button:hover) {
    background: var(--control-fill-hover);
  }
  .list,
  .needs-list {
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-thumb) transparent;
  }
  .goals {
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 0.4286rem;
    padding: 0.7143rem;
    border-radius: 1.1429rem;
    background: var(--surface-inset);
  }
  .goals-head {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 2.5714rem;
    padding-left: 0.8571rem;
  }
  /* Out to the panel's edges, where its scrollbar goes. */
  .list {
    gap: 0.2857rem;
    margin: 0 -0.7143rem -0.7143rem 0;
    padding: 0 0.7143rem 0.7143rem 0;
  }
  .list > * {
    flex: none;
  }
  .all {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 2.8571rem;
    padding: 0 0.8571rem;
    background: none;
  }
  .all span,
  .what {
    font-size: 0.9286rem;
    font-weight: 500;
    color: var(--foreground-quiet);
  }
  .all:hover,
  .goal:hover {
    background: var(--control-fill);
  }
  .all[aria-pressed="true"],
  .goal.on {
    background: var(--control-fill-hover);
  }
  hr {
    width: calc(100% - 1.7143rem);
    margin: 0.4286rem 0.8571rem;
    border: 0;
    border-top: 1px solid var(--board-border-subtle);
  }
  .goal {
    display: flex;
    align-items: center;
    border-radius: 0.8571rem;
  }
  .pick {
    flex: 1;
    min-width: 0;
    height: auto;
    padding: 0.5714rem 0 0.5714rem 0.5714rem;
    display: grid;
    grid-template-columns: 3.4286rem minmax(0, 1fr);
    align-items: center;
    gap: 0.7143rem;
    border-radius: 0.8571rem;
    background: none;
    text-align: left;
    line-height: 1.35;
  }
  .pick:hover,
  .star:hover {
    background: none;
  }
  .text {
    min-width: 0;
    display: grid;
  }
  .who,
  .what {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .star {
    flex: none;
    width: 2.5714rem;
    height: 3.1429rem;
    padding: 0;
    display: grid;
    place-items: center;
    background: none;
    color: var(--foreground-quiet);
  }
  button.star:hover {
    color: var(--foreground-color);
  }
  .star svg {
    width: 1.2857rem;
  }
  .star[aria-pressed="true"],
  .lit {
    color: var(--foreground-color);
  }
  .star[aria-pressed="true"] svg,
  .lit svg {
    fill: currentColor;
  }
  .add[aria-pressed="true"] {
    background: var(--control-fill-hover);
  }
  .add {
    height: 2.5714rem;
    padding: 0 1rem;
  }
  .needs-list {
    gap: 1.5714rem;
    margin-right: -0.8571rem;
    padding: 0 0.8571rem 0.2857rem 0;
  }
  .needs-list > * {
    flex: none;
  }
  h2,
  h3 {
    margin: 0;
    font: 600 1.1429rem/1.4 Plex, sans-serif;
  }
  section h2 {
    margin-bottom: 0.7143rem;
  }
  .chosen {
    display: grid;
    gap: 1rem;
    padding: 1rem 1.1429rem;
    border-radius: 1rem;
    background: var(--surface-inset);
  }
  .line-up {
    display: flex;
    align-items: center;
    gap: 0.5714rem;
  }
  .line-up .text {
    flex: 1;
  }
  .line-up h2 {
    font-size: 1.4286rem;
    color: var(--display-color);
  }
  .line-up :global(button) {
    height: 2.7143rem;
    padding: 0 1rem;
  }
  button:disabled,
  .line-up :global(button:disabled) {
    opacity: 0.5;
    cursor: default;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
    gap: 0.7143rem;
  }
  .card {
    padding: 0.8571rem 1rem 1rem;
    border-radius: 1rem;
    background: var(--surface-inset);
  }
  .pictured {
    display: grid;
    grid-template-columns: 4.8571rem minmax(0, 1fr);
    column-gap: 1rem;
    padding-left: 0.7143rem;
  }
  .art {
    grid-row: span 2;
    align-self: center;
    width: 4.8571rem;
    height: 4.8571rem;
    border-radius: 0.7143rem;
    object-fit: contain;
  }
  .top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.7143rem;
    margin-bottom: 0.7143rem;
  }
  h3 {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: 600 1rem/1.4 Manrope, sans-serif;
  }
  .top span {
    flex: none;
    font-size: 0.9286rem;
    color: var(--foreground-quiet);
  }
  .top .today {
    color: var(--done);
  }
  .shut .needs,
  .shut h3 {
    opacity: 0.6;
  }
  .needs {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.7143rem;
  }
  .pictured .needs {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .needs.single {
    grid-template-columns: minmax(0, 1fr);
  }
  .none {
    margin-top: 2.8571rem;
    text-align: center;
    color: var(--foreground-quiet);
  }
  @media (max-width: 860px) {
    .body {
      grid-template-columns: 19.2857rem minmax(0, 1fr);
      gap: 1.1429rem;
    }
  }
</style>
