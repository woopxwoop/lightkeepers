<script lang="ts">
  import { tick, untrack } from "svelte";
  import type { CharacterAnalyticsMode } from "#lib/definitions.js";
  import CharacterPanel from "./CharacterPanel.svelte";
  import { ELEMENTS, list, shortName, step, type Character, type Element, type Tab } from "./characters.ts";
  import Face from "./Face.svelte";
  import { goals } from "./goals.svelte.ts";
  import { iconOf } from "./live.ts";
  import { people } from "./people.svelte.ts";

  let search = $state("");
  let elements = $state.raw<Element[]>([]);
  let picked = $state<string>();
  /** Kept here so the next character opens on the same tab. */
  let tab = $state<Tab>("Builds");
  let mode = $state<CharacterAnalyticsMode>("stygian");
  let grid = $state<HTMLElement>();
  let iconsFailed = $state(false);

  let { data, loading, failed } = $derived(people.state);
  let everyone = $derived(data?.characters ?? []);
  let shown = $derived(list(everyone, { search, elements }));
  let strongest = $derived(list(everyone, { search: "", elements: [] })[0]);
  /** Stays open when a filter hides it. */
  let selected = $derived(everyone.find(({ id }) => id === picked) ?? strongest);
  /** The one tile Tab stops at; arrow keys move from there. */
  let stop = $derived(Math.max(0, shown.findIndex(({ id }) => id === selected?.id)));
  let row = $derived(tab === "Kit" || tab === "Teams & usage" || (tab === "You" && !!selected?.progress));
  let note = $derived.by(() => {
    if (people.stale || goals.offline || goals.outdated) return goals.offlineMessage;
    const owned = everyone.filter((character) => character.owned).length;
    const out = everyone.filter((character) => character.owned || !character.beta).length;
    return data?.hasRoster ? `${owned} of ${out} owned` : "";
  });

  /** "Hu Tao, level 90, C1", where the tile shows only the name. */
  const about = ({ name, owned, progress }: Character) =>
    [
      name,
      progress && `level ${progress.level}`,
      progress?.constellation && `C${progress.constellation}`,
      data?.hasRoster && !owned && "not owned",
    ]
      .filter(Boolean)
      .join(", ");

  // Another account starts on its strongest. After that a refresh can't swap the open character.
  $effect.pre(() => {
    const first = strongest?.id;
    untrack(() => (picked = first && (picked ?? first)));
  });

  // A tile that a refresh moves would lose the focus.
  $effect.pre(() => {
    void shown;
    const tile = document.activeElement as HTMLElement | null;
    if (!tile || !untrack(() => grid)?.contains(tile)) return;
    void tick().then(() => {
      if (tile.isConnected && document.activeElement === document.body) tile.focus({ preventScroll: true });
    });
  });

  // Follows the player, and stays put when a refresh moves the tiles.
  let open = $derived(selected?.id);
  $effect(() => {
    void [row, open, search, elements, grid];
    untrack(() => {
      if (open) grid?.children[stop]?.scrollIntoView({ block: "nearest", inline: "center" });
    });
  });

  function pick(id: string | undefined) {
    if (id !== selected?.id) goals.problem = "";
    picked = id;
  }

  export function openBuilds(id: string) {
    search = "";
    elements = [];
    tab = "Builds";
    pick(id);
  }

  function again() {
    void people.load();
    goals.refresh();
  }

  const toggle = <T,>(items: T[], item: T) =>
    items.includes(item) ? items.filter((other) => other !== item) : [...items, item];

  function move(event: KeyboardEvent, at: number) {
    if (!grid || event.altKey || event.ctrlKey || event.metaKey) return;
    const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    const to = step(event.key, at, shown.length, columns);
    if (to === null) return;
    event.preventDefault();
    pick(shown[to]?.id);
    (grid.children[to] as HTMLElement).focus();
  }
</script>

{#if !data}
  <div class="alone">
    {#if goals.outdated}
      <h1>{goals.offlineMessage}</h1>
    {:else if failed && !loading}
      <h1>Couldn't reach Lightkeepers</h1>
      <p>Check your internet connection, or try again in a minute.</p>
      <button class="primary" onclick={again}>Try again</button>
    {:else}
      <p role="status">Loading your characters...</p>
    {/if}
  </div>
{:else}
<div class="head">
  <h1 class="sr-only">Characters</h1>
  <input type="search" placeholder="Search" aria-label="Search characters" bind:value={search} />
  <div class="elements" role="group" aria-label="Elements">
    {#each ELEMENTS as element (element)}
      <button
        aria-label={element}
        title={element}
        aria-pressed={elements.includes(element)}
        class={{ dim: elements.length > 0 && !elements.includes(element) }}
        onclick={() => (elements = toggle(elements, element))}
      >
        {#if iconsFailed}
          {element}
        {:else}
          <img
            src="https://api.lightkeepers.moe/genshin/ui/{element.toLowerCase()}.webp"
            alt=""
            draggable="false"
            onerror={() => (iconsFailed = true)}
          />
        {/if}
      </button>
    {/each}
  </div>
  <p class="owned" role="status">{note}</p>
</div>

{#if !data.hasRoster}
  <div class="login">
    <strong>Log in to Genshin</strong>
    <span>Your characters and levels show here after you enter the game.</span>
  </div>
{/if}

<div class={["body", { row }]}>
  <div class="scroll">
    <div class="grid" bind:this={grid}>
      {#each shown as character, i (character.id)}
        <button
          class={["tile", { unowned: data.hasRoster && !character.owned }]}
          aria-pressed={character.id === selected?.id}
          tabindex={i === stop ? 0 : -1}
          title={about(character)}
          aria-label={about(character)}
          onclick={() => pick(character.id)}
          onkeydown={(event) => move(event, i)}
        >
          <Face icon={iconOf(character.icon)} element={character.element} lazy />
          <span class="who">{shortName(character.name)}</span>
        </button>
      {/each}
    </div>
    {#if !shown.length}<p class="none">No characters match.</p>{/if}
  </div>
  {#if selected}
    {#key selected.id}
      <CharacterPanel character={selected} hasRoster={data.hasRoster} wide={row} bind:tab bind:mode />
    {/key}
  {/if}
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
  .login {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.8571rem;
    padding: 0.8rem 1rem;
    border-radius: 0.7143rem;
    color: var(--foreground-color);
    background: var(--surface-selected);
  }
  .login span {
    color: var(--foreground-quiet);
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
  .elements {
    display: flex;
    gap: 0.1429rem;
  }
  .elements button {
    display: grid;
    place-items: center;
    min-width: 2.5714rem;
    height: 2.5714rem;
    padding: 0 0.5rem;
    border-radius: 0.6429rem;
    background: none;
    font-size: 0.8571rem;
  }
  .elements button:hover {
    background: var(--control-fill);
  }
  .elements button[aria-pressed="true"] {
    background: var(--control-fill-hover);
  }
  .elements img {
    width: 1.5714rem;
    height: 1.5714rem;
    filter: invert(1);
  }
  .elements .dim {
    opacity: 0.5;
  }
  .owned {
    margin-left: auto;
    color: var(--foreground-quiet);
  }
  .body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 34.2857rem;
    grid-template-rows: minmax(0, 1fr);
    gap: 1.7143rem;
    color: var(--foreground-color);
  }
  .scroll {
    /* Else the page follows an item that a refresh moved. */
    overflow-anchor: none;
    min-height: 0;
    /* Room for the selected tile's ring and the scrollbar. */
    margin: -0.2857rem -0.8571rem 0 -0.2857rem;
    padding: 0.2857rem 0.8571rem 0.2857rem 0.2857rem;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-thumb) transparent;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(5rem, 1fr));
    gap: 1rem 0.6429rem;
  }
  .tile {
    min-width: 0;
    height: auto;
    padding: 0;
    border-radius: 1rem;
    background: none;
    font-size: 0.8571rem;
    line-height: 1.35;
  }
  .tile :global(.face) {
    margin-bottom: 0.4286rem;
  }
  .tile:hover {
    --strength: 0.32;
    background: none;
  }
  .unowned :global(.face) {
    opacity: 0.5;
  }
  .tile[aria-pressed="true"] :global(.face) {
    opacity: 1;
    box-shadow: 0 0 0 0.1429rem var(--display-color);
  }
  .who {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }
  .row {
    display: flex;
    flex-direction: column;
    gap: 0.5714rem;
  }
  .row .scroll {
    flex: none;
    margin: -0.2857rem;
    padding: 0.2857rem;
    overflow: auto hidden;
    scrollbar-width: none;
  }
  .row .grid {
    grid: auto / auto-flow 3.4286rem;
    gap: 0.5714rem;
  }
  .row .tile {
    border-radius: 0.8571rem;
  }
  .row .tile :global(.face) {
    margin: 0;
  }
  .row .who {
    display: none;
  }
  .row .none {
    margin: 0;
    line-height: 3.4286rem;
  }
  .none {
    margin-top: 2.8571rem;
    text-align: center;
    color: var(--foreground-quiet);
  }
  /* Keep active filters in reach even in a short window. */
  @media (max-height: 460px) {
    .head:has(~ .row):not(:focus-within, :has(input:not(:placeholder-shown), [aria-pressed="true"])) {
      display: none;
    }
  }
  /* A small screen: the panel goes above the characters, and it all scrolls. */
  @media (max-width: 860px) {
    .head {
      flex-wrap: wrap;
      gap: 0.7143rem 1.2857rem;
    }
    .body:not(.row) {
      display: flex;
      flex-direction: column;
      overflow-y: auto;
    }
    .body:not(.row) .scroll {
      order: 1;
      flex: none;
      overflow: visible;
    }
  }
</style>
