<script lang="ts">
  import Builds from "./Builds.svelte";
  import { opening, type Character, type Element } from "./characters.ts";
  import { dismiss, escape } from "./escape.ts";
  import GoalEditor from "./GoalEditor.svelte";
  import { goals } from "./goals.svelte.ts";
  import { fromSite, iconOf, toSite } from "./live.ts";
  import { people } from "./people.svelte.ts";
  import You from "./You.svelte";

  const TABS = ["You", "Builds"] as const;
  type Tab = (typeof TABS)[number];

  let {
    character,
    hasRoster,
    tab = $bindable(),
  }: { character: Character; hasRoster: boolean; tab: Tab } = $props();

  /** The Traveler has builds and a goal for each element. */
  let chosen = $state<string>();
  let choice = $derived(opening(character, chosen, (item) => !!goals.of("character", item)));
  let several = $derived(character.goals.length > 1);
  let element = $derived(character.element ?? (choice?.element as Element | undefined) ?? null);
  let goal = $derived(choice && goals.of("character", choice.item));
  /** "Lv 80/90 → 90/90" and "1/8/7 → 1/9/9", in the site's words. */
  let change = $derived((goal ? goal.summary : choice?.suggested)?.split(", ") ?? []);

  let builds = $derived(people.builds[choice?.item ?? character.id]);
  let known = $derived(builds?.data?.builds);
  $effect(() => people.want(choice?.item ?? character.id));

  /** The item whose goal is being edited. It opens once a new goal has arrived. */
  let editing = $state<string>();
  let editor = $derived(goals.editable && editing === choice?.item && goal?.start && goal.target);
  /** The build card needs the page's whole width. */
  let wide = $derived(tab === "You" && character.progress !== null);
  let art = $derived([character.splash, character.art].filter((url) => url !== null));
  let artFailed = $state(0);
  let list = $state<HTMLElement>();

  async function add() {
    if (!choice) return;
    const { item } = choice;
    if (await goals.add("character", item)) editing = item;
  }

  function move(event: KeyboardEvent) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    tab = tab === "You" ? "Builds" : "You";
    (list?.children[TABS.indexOf(tab)] as HTMLElement).focus();
  }
</script>

{#snippet switcher()}
  {#if several}
    <div class="elements" role="group" aria-label="Element">
      {#each character.goals as { item, element } (item)}
        <button
          aria-label={element}
          title={element}
          aria-pressed={item === choice?.item}
          data-element={element}
          onclick={() => {
            chosen = item;
            editing = undefined;
            goals.problem = "";
          }}
        >
          <img
            src="https://api.lightkeepers.moe/genshin/ui/{element.toLowerCase()}.webp"
            alt=""
            draggable="false"
          />
        </button>
      {/each}
    </div>
  {/if}
{/snippet}

<section
  class={["panel", { wide }]}
  aria-label={character.name}
  data-element={element}
  {@attach wide && !editor && escape(() => (tab = "Builds"))}
>
  <div class="top">
    {#if !wide}
    {#if art[artFailed]}
      <img
        class={["splash", { plain: art[artFailed] === character.art }]}
        src={art[artFailed]}
        alt=""
        draggable="false"
        onerror={() => artFailed++}
      />
    {/if}
    <div class="shade"></div>
    <div class="intro">
      <h2>{character.name}</h2>
      {#if known?.title}<span class="epithet">{known.title}</span>{/if}
      <span class="facts">
        {#if element}
          <img
            src="https://api.lightkeepers.moe/genshin/ui/{element.toLowerCase()}.webp"
            alt=""
            draggable="false"
          />{element}<i>·</i>
        {/if}
        {character.weaponType}<i>·</i>
        <span role="img" aria-label="{character.rarity} star">{"★".repeat(character.rarity)}</span>
        {#if character.beta}<i>·</i>Beta{/if}
      </span>
      {@render switcher()}
    </div>
    {/if}
    <div class="tabs" role="tablist" aria-label="Character sections" bind:this={list}>
      {#each TABS as name (name)}
        <button
          role="tab"
          id="tab-{name}"
          aria-selected={tab === name}
          aria-controls="character-tab"
          tabindex={tab === name ? 0 : -1}
          onkeydown={move}
          onclick={() => {
            tab = name;
            editing = undefined;
          }}>{name}</button
        >
      {/each}
    </div>
    {#if wide}{@render switcher()}{/if}
  </div>

  {#key tab + (choice?.item ?? "")}
    <div class="body" id="character-tab" role="tabpanel" aria-labelledby="tab-{tab}">
      {#if editor && goal?.start && goal.target}
        <h3>Edit goal</h3>
        {#if goals.problem}<p class="problem" role="alert">{goals.problem}</p>{/if}
        {#key goal.id}
          <div {@attach dismiss(() => (editing = undefined))}>
            <GoalEditor
              name={goal.name}
              start={fromSite(goal.start)}
              target={fromSite(goal.target)}
              action="Save"
              busy={goals.busy}
              onsave={async (target) => {
                const id = goal.id;
                if (await goals.change({ edit: "target", id, target: toSite(target) }))
                  editing = undefined;
              }}
              oncancel={() => {
                editing = undefined;
                goals.problem = "";
              }}
            />
          </div>
        {/key}
      {:else if tab === "You"}
        {#if character.progress}
          <You {character} progress={character.progress} {element} {known} />
        {:else if character.owned}
          <p class="none">Log in to Genshin to see your levels here.</p>
        {:else if hasRoster}
          <p class="none">You don't own {character.name}.</p>
        {:else}
          <p class="none">Your levels show here after you log in to Genshin.</p>
        {/if}
      {:else if known?.builds}
        <Builds builds={known.builds} progress={character.progress} />
      {:else if known?.outdated}
        <p class="none">{character.name} changed recently. New builds are on the way.</p>
      {:else if builds?.data}
        <p class="none">No builds yet.</p>
      {:else if builds?.failed && !builds.loading}
        <div class="none">
          <p>{goals.outdated ? goals.offlineMessage : "Couldn't load builds."}</p>
          <button onclick={() => people.want(choice?.item ?? character.id)}>Try again</button>
        </div>
      {:else}
        <p class="none">Loading builds...</p>
      {/if}
    </div>
  {/key}

  {#if choice && !editor}
    <div class="goal">
      <div class="what">
        {#if goals.problem}
          <span class="problem" role="alert">{goals.problem}</span>
        {:else}
          <span class={{ added: goal }}>
            {#if goal}
              In planner
            {:else}
              {change.length ? "Suggested" : "No suggested"} {several ? `${choice.element} goal` : "goal"}
            {/if}
          </span>
          {#each change as part (part)}<strong>{part}</strong>{/each}
        {/if}
      </div>
      {#if goals.offline}
        <span class="offline">{goals.outdated ? "Update the app to change goals." : "You can't change goals while offline."}</span>
      {:else if goal}
        <button
          disabled={!goals.editable || goals.busy}
          onclick={() => goal && goals.change({ edit: "remove", id: goal.id })}>Remove</button
        >
        <button
          disabled={!goals.editable || goals.busy || !goal.start || !goal.target}
          onclick={() => (editing = choice.item)}>Edit goal</button
        >
      {:else}
        <button class={{ add: change.length }} disabled={!goals.editable || goals.busy} onclick={add}>
          Add to planner
        </button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .panel {
    min-height: 0;
    display: flex;
    flex-direction: column;
    border-radius: 1.1429rem;
    background: #18181b;
    overflow: hidden;
  }
  .wide {
    position: relative;
    flex: 1;
  }
  .wide .top {
    height: auto;
    flex-direction: row;
    align-items: center;
    justify-content: flex-start;
    gap: 1.4286rem;
  }
  .wide .elements {
    margin: 0;
  }
  .wide .body {
    padding: 0.4286rem;
  }
  /* The build card fits the height. The goal editor may have to scroll. */
  .wide .body:has(> :global(.stage)) {
    overflow: auto hidden;
  }
  .wide .body > :global(:not(.stage)) {
    width: min(100%, 34.2857rem);
    margin: 0 auto;
  }
  .top {
    position: relative;
    flex: none;
    height: 13.1429rem;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    overflow: hidden;
    border-bottom: 1px solid rgb(255 255 255 / 0.1);
  }
  /* The wish art is 2:1 with the figure in the middle: keep the upper body,
     right of the name. */
  .splash {
    position: absolute;
    top: -4.4286rem;
    right: -23.5714rem;
    width: 68.5714rem;
    animation: appear 0.2s ease;
  }
  .splash.plain {
    top: -5.7143rem;
    right: -8.5714rem;
    width: 34.2857rem;
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
  .shade {
    position: absolute;
    inset: 0;
    background:
      linear-gradient(90deg, rgb(24 24 27 / 0.8), transparent 60%),
      linear-gradient(transparent 35%, rgb(24 24 27 / 0.8) 78%, #18181b);
  }
  .intro {
    position: relative;
    display: grid;
    gap: 0.1429rem;
    padding: 0 1.4286rem 0.2857rem;
  }
  h2,
  h3 {
    margin: 0;
    font: 600 1.8571rem/1.2 Plex, sans-serif;
  }
  .epithet {
    font-size: 0.9286rem;
    font-weight: 700;
    color: rgb(var(--tint, 255 255 255));
  }
  .facts {
    display: flex;
    align-items: center;
    font-size: 0.9286rem;
    color: #d0d0d5;
  }
  .facts img {
    width: 1.1429rem;
    height: 1.1429rem;
    margin-right: 0.3571rem;
    filter: invert(1);
  }
  i {
    margin: 0 0.5rem;
    font-style: normal;
    opacity: 0.6;
  }
  .elements {
    display: flex;
    gap: 0.1429rem;
    margin: 0.2857rem 0 0 -0.2857rem;
  }
  .elements button {
    display: grid;
    place-items: center;
    width: 2.5714rem;
    height: 2.5714rem;
    padding: 0;
    border-radius: 0.6429rem;
    background: none;
  }
  .elements button:hover {
    background: rgb(255 255 255 / 0.09);
  }
  .elements [aria-pressed="true"] {
    background: rgb(var(--tint) / 0.45);
  }
  .elements img {
    width: 1.4286rem;
    height: 1.4286rem;
    filter: invert(1);
  }
  .tabs {
    position: relative;
    display: flex;
    padding: 0 0.5714rem;
  }
  .tabs button {
    height: 2.8571rem;
    padding: 0 0.8571rem;
    border-radius: 0;
    background: none;
    box-shadow: none;
    font-size: 1rem;
    font-weight: 600;
    color: #b6b6bb;
  }
  .tabs button:hover {
    color: #fff;
  }
  .tabs [aria-selected="true"] {
    box-shadow: inset 0 -0.1429rem rgb(var(--tint, 255 255 255));
    color: #f5f5f6;
  }
  .body {
    flex: 1;
    min-height: 0;
    padding: 1.1429rem 1.4286rem 1.4286rem;
    display: flex;
    flex-direction: column;
    gap: 1.4286rem;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: #55555e transparent;
  }
  .body > :global(:not(.stage)) {
    flex: none;
  }
  h3 {
    margin-bottom: -0.5714rem;
    font-size: 1.0714rem;
  }
  .none {
    margin-top: 1.7143rem;
    text-align: center;
    color: #b6b6bb;
  }
  .goal {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.5714rem;
    min-height: 4.8571rem;
    padding: 0.7143rem 1.4286rem;
    border-top: 1px solid rgb(255 255 255 / 0.1);
  }
  .what {
    flex: 1;
    min-width: 0;
    display: grid;
    font-size: 0.9286rem;
    line-height: 1.4;
  }
  .what span {
    color: #b6b6bb;
  }
  .what .added {
    color: #7ee0a1;
  }
  .problem {
    color: #ffb4ab;
  }
  .offline {
    max-width: 18.5714rem;
    font-size: 0.9286rem;
    text-align: right;
    color: #b6b6bb;
  }
  .what strong {
    font-weight: 600;
  }
  .goal button {
    flex: none;
    height: 2.7143rem;
    padding: 0 1rem;
    border-radius: 0.7143rem;
    background: rgb(255 255 255 / 0.09);
    font-size: 1rem;
    font-weight: 600;
  }
  .none button {
    margin-top: 0.8571rem;
  }
  .goal button:hover:enabled {
    background: rgb(255 255 255 / 0.16);
  }
  .goal .add {
    background: #e4e4e7;
    color: #131316;
    font-weight: 700;
  }
  .goal .add:hover:enabled {
    background: #fff;
  }
  /* Beside the tabs, to leave the card its height. */
  .wide .goal {
    position: absolute;
    top: 0;
    right: 0;
    height: 2.8571rem;
    min-height: 0;
    padding: 0 0.4286rem;
    border: 0;
  }
  .wide .what {
    display: flex;
    gap: 0.7143rem;
    white-space: nowrap;
  }
  .wide .offline {
    max-width: none;
  }
  .wide .goal button {
    height: 2.1429rem;
    padding: 0 0.7857rem;
    font-size: 0.9286rem;
  }
  @media (max-width: 860px) {
    .panel:not(.wide) {
      flex: none;
      width: min(100%, 34.2857rem);
      margin: 0 auto;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .splash {
      animation: none;
    }
  }
</style>
