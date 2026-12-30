<script lang="ts">
  /** The site's Abyss, Stygian and Theater pages, for the player's last upload. */
  import { goals } from "../goals.svelte.ts";
  import BoardView from "./BoardView.svelte";
  import Emblem from "./Emblem.svelte";
  import { teams } from "./endgame.svelte.ts";
  import { TAB_NAMES, type EndgameTab } from "./tabs.ts";
  import Theater from "./Theater.svelte";

  /** The shell's header has the tabs. */
  let { tab }: { tab: EndgameTab } = $props();

  let when = $state<string>();
  let scroll = $state<HTMLElement>();

  let { data, loading, failed } = $derived(teams.state);
  let board = $derived(tab === "theater" ? null : data?.[tab]);
  let season = $derived(data?.theater?.find((s) => s.when === when) ?? data?.theater?.[0]);

  $effect(() => {
    void tab;
    scroll?.scrollTo(0, 0);
  });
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
    <h1 class="sr-only">{TAB_NAMES[tab].title}</h1>
    <div class="top">
      <p class="meta">
        {#if tab !== "theater"}
          {board?.meta.join(" · ")}
        {:else if season}
          {season.countdown} ·
          {#each season.elements as element (element)}<Emblem {element} />{/each}
        {/if}
      </p>
      <p class="state" role="status">
        {failed || goals.offline || goals.outdated ? goals.offlineMessage : ""}
      </p>
    </div>

    {#if !data.hasRoster}
      <div class="login">
        <strong>Log in to Genshin</strong>
        <span>
          {tab === "theater" ? "Your cast shows" : "Teams that match what you own show"} here after you enter the game.
        </span>
      </div>
    {/if}

    {#if tab === "theater"}
      {#if data.theater}
        <Theater seasons={data.theater} people={data.characters} hasRoster={data.hasRoster} bind:when />
      {:else}
        {@render unloaded("Theater")}
      {/if}
    {:else if board}
      {#key tab}
        <BoardView mode={tab} {board} people={data.characters} />
      {/key}
    {:else if data.hasRoster}
      {@render unloaded(`${TAB_NAMES[tab].label} teams`)}
    {/if}
  </div>
{/if}

<style>
  .endgame {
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
    scrollbar-color: var(--scrollbar-thumb) transparent;
    color: var(--foreground-color);
  }
  .endgame > :global(*) {
    flex: none;
  }
  .endgame :global(section) {
    padding: 1.1429rem;
    border-radius: 1rem;
    background: var(--surface-inset);
  }
  .endgame :global(section h2) {
    margin: 0;
    font: 600 1.1429rem/1.4 Plex, sans-serif;
  }
  .endgame :global(.empty) {
    padding: 3.4286rem 1.1429rem;
    border-radius: 1rem;
    text-align: center;
    font-size: 1rem;
    color: var(--foreground-mid);
    background: var(--surface-inset);
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .state {
    font-size: 0.9286rem;
    color: var(--foreground-quiet);
  }
  h1 {
    color: var(--display-color);
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 0.4286rem;
    min-height: 1.2857rem;
    font-size: 0.8571rem;
    font-weight: 500;
    color: var(--foreground-mid);
  }
  .login {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.8571rem;
    padding: 0.7857rem 1rem;
    border-radius: 0.7143rem;
    background: var(--surface-selected);
  }
  .login span {
    color: var(--foreground-quiet);
  }
  .again {
    height: 2.5714rem;
    margin-top: 1.1429rem;
    padding: 0 0.8571rem;
    border-radius: 0.6429rem;
    font-size: 0.9286rem;
    color: var(--foreground-color);
    background: var(--control-fill);
  }
  .again:not(:disabled):hover {
    background: var(--control-fill-hover);
  }
  .alone {
    margin: auto;
    display: grid;
    justify-items: center;
    gap: 1rem;
    text-align: center;
    color: var(--foreground-color);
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
</style>
