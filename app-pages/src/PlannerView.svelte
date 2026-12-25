<script lang="ts">
  import type { Snippet } from "svelte";
  import Face from "./Face.svelte";
  import { fallback } from "./image.ts";
  import type { Need, Section } from "./planner.ts";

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
    empty,
    crafting = false,
    oncraft,
    onshow,
    onstar,
    onadd,
    actions,
    editor,
    picker,
    busy = false,
    problem = "",
  }: {
    rows: Row[];
    /** "starred", "all" or a goal's id. */
    shown: string;
    sections: Section[];
    status: string;
    /** Said when there is nothing to list. */
    empty: string;
    /** The counts are what crafting would leave. */
    crafting?: boolean;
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
    /** A change is being saved. */
    busy?: boolean;
    /** Why the last change failed. */
    problem?: string;
  } = $props();

  let one = $derived(rows.find(({ id }) => id === shown));
  let starred = $derived(rows.filter((row) => row.starred).length);
  const count = (n: number) => n.toLocaleString("en-US");
</script>

{#snippet need({ name, icon, held, needed }: Need)}
  <div
    class={["need", { met: held >= needed }]}
    role="img"
    title={name}
    aria-label="{name}: {count(held)} of {count(needed)}"
  >
    <img src={icon} alt="" draggable="false" onerror={fallback} />
    <span class="amount">
      {#if held >= needed}
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
      {/if}
      <span><b>{count(held)}</b>/{count(needed)}</span>
    </span>
    <span class="bar"><span style:width="{Math.min(100, (held / needed) * 100)}%"></span></span>
  </div>
{/snippet}

{#snippet star()}
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z" />
  </svg>
{/snippet}

<div class="head">
  <h1>Planner</h1>
  {#if problem}<p role="alert" class="problem">{problem}</p>{:else}<p role="status">{status}</p>{/if}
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

<div class={["body", { crafting }]}>
  <div class="goals" role="group" aria-label="Goals">
    <button class="all" aria-pressed={shown === "starred"} onclick={() => onshow("starred")}>
      Starred goals <span>{starred}</span>
    </button>
    <button class="all" aria-pressed={shown === "all"} onclick={() => onshow("all")}>
      All goals <span>{rows.length}</span>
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
            disabled={busy}
            onclick={() => onstar(row.id)}
          >
            {@render star()}
          </button>
        {:else if row.starred}
          <span class="star lit" role="img" aria-label="Starred">{@render star()}</span>
        {/if}
      </div>
    {/each}
    {#if onadd}<button class="add" aria-pressed={!!picker} onclick={onadd}>Add a goal</button>{/if}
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
            <div class={["card", { shut: !card.open }]}>
              <div class="top">
                <h3 title={card.title}>{card.title}</h3>
                {#if card.note}
                  <span class={{ today: card.note === "Open today" }}>{card.note}</span>
                {/if}
              </div>
              <div class={["needs", { single: card.needs.length === 1 }]}>
                {#each card.needs as item, j (j)}{@render need(item)}{/each}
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
    gap: 1.4286rem;
    min-height: 2.5714rem;
    color: #f5f5f6;
  }
  h1 {
    margin-right: auto;
  }
  .head p {
    color: #b6b6bb;
  }
  .head .problem {
    color: #ffb4ab;
  }
  .craft {
    display: flex;
    align-items: center;
    gap: 0.7143rem;
    height: 2.5714rem;
    padding: 0 0.7143rem 0 1rem;
    border-radius: 0.7143rem;
    background: rgb(255 255 255 / 0.09);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }
  .craft:hover {
    background: rgb(255 255 255 / 0.16);
  }
  .craft input:checked {
    background: #7db8ff;
  }
  .body {
    --done: #7ee0a1;
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 21.4286rem minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: 1.7143rem;
    color: #f5f5f6;
  }
  /* Blue all over, so it's clear these aren't the counts in the bag. */
  .body.crafting {
    --done: #7db8ff;
  }
  button,
  .line-up :global(button) {
    border-radius: 0.7143rem;
    background: rgb(255 255 255 / 0.09);
    font-size: 1rem;
    font-weight: 600;
  }
  button:hover,
  .line-up :global(button:hover) {
    background: rgb(255 255 255 / 0.16);
  }
  .goals,
  .needs-list {
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: #55555e transparent;
  }
  .goals {
    gap: 0.2857rem;
    padding: 0.7143rem;
    border-radius: 1.1429rem;
    background: #18181b;
  }
  .goals > * {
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
    color: #b6b6bb;
  }
  .all:hover,
  .goal:hover {
    background: rgb(255 255 255 / 0.06);
  }
  .all[aria-pressed="true"],
  .goal.on {
    background: rgb(255 255 255 / 0.13);
  }
  hr {
    width: calc(100% - 1.7143rem);
    margin: 0.4286rem 0.8571rem;
    border: 0;
    border-top: 1px solid rgb(255 255 255 / 0.1);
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
    color: #8a8a91;
  }
  button.star:hover {
    color: #fff;
  }
  .star svg {
    width: 1.2857rem;
  }
  .star[aria-pressed="true"],
  .lit {
    color: #f5f5f6;
  }
  .star[aria-pressed="true"] svg,
  .lit svg {
    fill: currentColor;
  }
  .add[aria-pressed="true"] {
    background: rgb(255 255 255 / 0.2);
  }
  .add {
    height: 2.8571rem;
    margin-top: 0.4286rem;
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
    background: #18181b;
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
    background: #18181b;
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
    color: #b6b6bb;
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
  .need {
    display: grid;
    justify-items: center;
    gap: 0.2857rem;
    font-size: 0.9286rem;
    color: #b6b6bb;
  }
  .need img {
    width: 2.8571rem;
    height: 2.8571rem;
    object-fit: contain;
  }
  .amount {
    display: flex;
    align-items: center;
    gap: 0.2143rem;
    white-space: nowrap;
  }
  b {
    font-weight: 700;
    color: #f5f5f6;
  }
  .amount svg {
    width: 0.9286rem;
    stroke-width: 3;
    color: var(--done);
  }
  .met img {
    opacity: 0.5;
  }
  .met b {
    color: inherit;
  }
  .bar {
    width: 100%;
    height: 0.2143rem;
    border-radius: 0.1429rem;
    overflow: hidden;
    background: rgb(255 255 255 / 0.12);
  }
  .bar span {
    display: block;
    height: 100%;
    background: #e4e4e7;
  }
  .met .bar span {
    background: var(--done);
  }
  .single {
    grid-template-columns: minmax(0, 1fr);
  }
  .single .need {
    grid-template-columns: 2.8571rem minmax(0, 1fr);
    justify-items: start;
    column-gap: 0.8571rem;
    font-size: 1rem;
  }
  .single img {
    grid-row: span 2;
  }
  .single .amount {
    align-self: end;
  }
  .none {
    margin-top: 2.8571rem;
    text-align: center;
    color: #b6b6bb;
  }
  @media (max-width: 860px) {
    .body {
      grid-template-columns: 19.2857rem minmax(0, 1fr);
      gap: 1.1429rem;
    }
  }
</style>
