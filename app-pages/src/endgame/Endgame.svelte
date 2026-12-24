<script lang="ts">
  /** The site's Abyss, Stygian and Theater pages, for the player's last upload. */
  import { goals } from "../goals.svelte.ts";
  import BoardView from "./BoardView.svelte";
  import Emblem from "./Emblem.svelte";
  import { teams } from "./endgame.svelte.ts";
  import Theater from "./Theater.svelte";

  const TABS = [
    { id: "abyss", label: "Abyss", title: "Spiral Abyss" },
    { id: "stygian", label: "Stygian", title: "Stygian Onslaught" },
    { id: "theater", label: "Theater", title: "Imaginarium Theater" },
  ] as const;
  type Tab = (typeof TABS)[number];

  let tab = $state.raw<Tab>(TABS[0]);
  let when = $state<string>();
  let scroll = $state<HTMLElement>();

  let { data, loading, failed } = $derived(teams.state);
  let board = $derived(tab.id === "theater" ? null : data?.[tab.id]);
  let season = $derived(data?.theater?.find((s) => s.when === when) ?? data?.theater?.[0]);

  function show(next: Tab) {
    tab = next;
    scroll?.scrollTo(0, 0);
  }
  function again() {
    void teams.load();
    goals.refresh();
  }
</script>

{#snippet unloaded(what: string)}
  <div class="empty">
    <p>Could not load {what} right now.</p>
    <button class="again" disabled={loading} onclick={again}>Try again</button>
  </div>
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
      <p role="status">Loading your teams...</p>
    {/if}
  </div>
{:else}
  <div class="endgame" bind:this={scroll}>
    <div class="top">
      <div class="tabs" role="group" aria-label="Modes">
        {#each TABS as t (t.id)}
          <button aria-pressed={t === tab} onclick={() => show(t)}>{t.label}</button>
        {/each}
      </div>
      <p class="state" role="status">
        {failed || goals.offline || goals.outdated ? goals.offlineMessage : ""}
      </p>
    </div>
    <div>
      <h1>{tab.title}</h1>
      <p class="meta">
        {#if tab.id !== "theater"}
          {board?.meta.join(" · ")}
        {:else if season}
          {season.countdown} ·
          {#each season.elements as element (element)}<Emblem {element} />{/each}
        {/if}
      </p>
    </div>

    {#if !data.hasRoster}
      <div class="login">
        <strong>Log in to Genshin</strong>
        <span>
          {tab.id === "theater" ? "Your cast shows" : "Teams that match what you own show"} here after you enter the game.
        </span>
      </div>
    {/if}

    {#if tab.id === "theater"}
      {#if data.theater}
        <Theater seasons={data.theater} people={data.characters} hasRoster={data.hasRoster} bind:when />
      {:else}
        {@render unloaded("Theater")}
      {/if}
    {:else if board}
      {#key tab.id}
        <BoardView mode={tab.id} {board} people={data.characters} />
      {/key}
    {:else if data.hasRoster}
      {@render unloaded(`${tab.label} teams`)}
    {/if}
  </div>
{/if}

<style>
  /* The site's own colors, so the page looks like it. */
  .endgame {
    --fg: #f4f1e8;
    --mid: #f3e6c9;
    --ink: #08080a;
    --raised: #131316;
    --fill: rgb(255 255 255 / 0.06);
    --fill-hover: rgb(255 255 255 / 0.1);
    --quiet: rgb(244 241 232 / 0.06);
    --line: rgb(244 241 232 / 0.14);
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 1.1429rem;
    /* Room for a card's ring and the scrollbar. */
    margin: 0 -0.8571rem 0 -2px;
    padding: 0 0.8571rem 2px 2px;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: #55555e transparent;
    color: var(--fg);
  }
  .endgame > :global(*) {
    flex: none;
  }
  .endgame :global(section) {
    padding: 1.1429rem;
    border-radius: 0.8571rem;
    background: var(--raised);
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .endgame :global(section h2) {
    margin: 0;
    font: 600 0.9286rem/1.4 Plex, sans-serif;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .endgame :global(.empty) {
    padding: 3.4286rem 1.1429rem;
    border-radius: 0.8571rem;
    text-align: center;
    font-size: 1rem;
    color: var(--mid);
    background: var(--raised);
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .tabs {
    display: inline-flex;
    gap: 0.2857rem;
    padding: 3px;
    border-radius: 0.5rem;
    background: var(--fill);
  }
  .tabs button {
    height: 2.1429rem;
    padding: 0 1rem;
    border-radius: 0.3571rem;
    font: 600 0.9286rem/1 Plex, sans-serif;
    color: var(--mid);
    background: none;
  }
  .tabs button:hover {
    color: var(--fg);
    background: var(--fill-hover);
  }
  .tabs button[aria-pressed="true"] {
    color: var(--ink);
    background: var(--fg);
  }
  .state {
    font-size: 0.9286rem;
    color: #b6b6bb;
  }
  .endgame h1 {
    font-size: 1.4286rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 0.4286rem;
    min-height: 1.2857rem;
    margin-top: 3px;
    font-size: 0.8571rem;
    font-weight: 500;
    color: var(--mid);
  }
  .login {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.8571rem;
    padding: 0.7857rem 1rem;
    border-radius: 0.7143rem;
    background: #24242b;
  }
  .login span {
    color: #bbb7b0;
  }
  .again {
    height: 2.2857rem;
    margin-top: 1.1429rem;
    padding: 0 0.8571rem;
    border-radius: 0.5rem;
    font-size: 0.9286rem;
    color: var(--fg);
    background: var(--fill-hover);
  }
  .alone {
    margin: auto;
    display: grid;
    justify-items: center;
    gap: 1rem;
    text-align: center;
  }
  .alone h1 {
    font-size: 1.8571rem;
  }
  .alone p {
    color: #bbb7b0;
  }
  .alone button {
    height: 3.1429rem;
    margin-top: 0.4286rem;
    padding: 0 1.4286rem;
    border-radius: 0.7143rem;
    font-size: 1rem;
  }
</style>
