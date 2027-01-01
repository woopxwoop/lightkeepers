<script lang="ts">
  import type { CharacterAnalyticsMode } from "#lib/definitions.js";
  import SegmentedControl from "#lib/ui/components/SegmentedControl.svelte";
  import Kit from "./Kit.svelte";
  import TeamsUsage from "./TeamsUsage.svelte";
  import Builds from "./Builds.svelte";
  import { TABS, type Tab, opening, shownBuild, type Character, type Element } from "./characters.ts";
  import { dismiss, escape } from "./escape.ts";
  import GoalEditor from "./GoalEditor.svelte";
  import { goals } from "./goals.svelte.ts";
  import { fromSite, toSite } from "./live.ts";
  import { people } from "./people.svelte.ts";
  import You from "./You.svelte";

  let {
    character,
    hasRoster,
    wide,
    mode = $bindable(),
    tab = $bindable(),
  }: { character: Character; hasRoster: boolean; wide: boolean; mode: CharacterAnalyticsMode; tab: Tab } = $props();

  /** The Traveler has builds and a goal for each element. */
  let chosen = $state<string>();
  let choice = $derived(opening(character, chosen, (item) => !!goals.of("character", item)));
  let several = $derived(character.goals.length > 1);
  let element = $derived(character.element ?? (choice?.element as Element | undefined) ?? null);
  let goal = $derived(choice && goals.of("character", choice.item));
  /** "Lv 80/90 → 90/90" and "1/8/7 → 1/9/9", in the site's words. */
  let change = $derived((goal ? goal.summary : choice?.suggested)?.split(", ") ?? []);

  let id = $derived(choice?.item ?? character.id);
  let builds = $derived(people.builds.states[id]);
  let known = $derived(builds?.data?.value);
  let kit = $derived(people.kit.states[id]);
  /** The build picked for `id`. */
  let picked = $state.raw<{ id: string; build: string }>();
  let shown = $derived(known && shownBuild(known, picked?.id === id ? picked.build : undefined, choice?.build));
  let options = $derived(known?.separateBuilds?.map(({ id, name }) => ({ value: id, label: name })) ?? []);
  $effect(() => {
    if (tab === "Kit") people.show(people.kit, id);
    // Both Travelers share goal items by element. Usage belongs to the roster character.
    else if (tab === "Teams & usage") people.show(people.analytics[mode], character.id);
    else people.show(people.builds, id);
  });

  /** The item whose goal is being edited. It opens once a new goal has arrived. */
  let editing = $state<string>();
  let editor = $derived(goals.editable && editing === choice?.item && goal?.start && goal.target);
  let art = $derived([character.splash, character.art].filter((url) => url !== null));
  let artFailed = $state(0);
  let list = $state<HTMLElement>();

  async function add() {
    if (!choice) return;
    const { item, suggested } = choice;
    editing = item;
    const look = { name: character.name, icon: character.icon, summary: suggested };
    const saved = await goals.add("character", item, look).saved;
    if (!saved && editing === item) editing = undefined;
  }

  function move(event: KeyboardEvent) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const delta = event.key === "ArrowLeft" ? -1 : 1;
    tab = TABS[(TABS.indexOf(tab) + delta + TABS.length) % TABS.length]!;
    editing = undefined;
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
    <div class="sections" role="tablist" aria-label="Character sections" bind:this={list}>
      {#each TABS as name (name)}
        <button
          role="tab"
          id="tab-{TABS.indexOf(name)}"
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
    {#if wide}{@render switcher()}{@render goalBar()}{/if}
  </div>

  {#key tab + (choice?.item ?? "")}
    <div class="body" id="character-tab" role="tabpanel" aria-labelledby="tab-{TABS.indexOf(tab)}">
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
              onsave={(target) => {
                void goals.change({ edit: "target", id: goal.id, target: toSite(target) });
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
      {:else if tab === "Kit"}
        {#if kit?.data}
          <Kit {character} kit={kit.data.value} />
        {:else if kit?.failed && !kit.loading}
          <div class="none">
            <p>Couldn't load kit.</p>
            <button onclick={() => people.kit.want(id)}>Try again</button>
          </div>
        {:else}
          <p class="none" role="status">Loading kit...</p>
        {/if}
      {:else if tab === "Teams & usage"}
        <TeamsUsage id={character.id} name={character.name} bind:mode />
      {:else if shown?.build}
        {#if options.length > 1}
          <div class="build">
            <SegmentedControl
              {options}
              bind:value={() => shown.id ?? "", (build) => (picked = { id, build })}
              fill
              aria-label="Build"
            />
          </div>
        {/if}
        <!-- A tooltip must not outlast its build. -->
        {#key shown.id}
          <Builds builds={shown.build} progress={character.progress} />
        {/key}
      {:else if known?.outdated}
        <p class="none">{character.name} changed recently. New builds are on the way.</p>
      {:else if builds?.data}
        <p class="none">No builds yet.</p>
      {:else if builds?.failed && !builds.loading}
        <div class="none">
          <p>{goals.outdated ? goals.offlineMessage : "Couldn't load builds."}</p>
          <button onclick={() => people.builds.want(id)}>Try again</button>
        </div>
      {:else}
        <p class="none">Loading builds...</p>
      {/if}
    </div>
  {/key}

  {#if !wide}{@render goalBar()}{/if}
</section>

{#snippet goalBar()}
  {#if choice && !editor}
    <div class="goal">
      <div class="what">
        {#if goals.problem}
          <span class="problem" role="alert">{goals.problem}</span>
        {:else}
          <span class={{ added: goal }}>
            {#if goal}
              In Goals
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
          disabled={!goals.editable}
          onclick={() => goal && goals.change({ edit: "remove", id: goal.id })}>Remove</button
        >
        <button
          disabled={!goals.editable || !(goals.busy || (goal.start && goal.target))}
          onclick={() => (editing = choice.item)}>Edit goal</button
        >
      {:else}
        <button class={{ primary: change.length }} disabled={!goals.editable} onclick={add}>
          Add to Goals
        </button>
      {/if}
    </div>
  {/if}
{/snippet}

<style>
  .panel {
    min-height: 0;
    display: flex;
    flex-direction: column;
    border-radius: 1.1429rem;
    background: var(--surface-inset);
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
    flex-wrap: wrap;
    gap: 0 0.5rem;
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
  .wide .body > :global(:not(.stage, .kit, .usage)) {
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
    border-bottom: 1px solid var(--board-border-subtle);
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
      linear-gradient(90deg, color-mix(in srgb, var(--surface-inset) 80%, transparent), transparent 60%),
      linear-gradient(transparent 35%, color-mix(in srgb, var(--surface-inset) 80%, transparent) 78%, var(--surface-inset));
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
    color: var(--foreground-mid);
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
    background: var(--control-fill);
  }
  .elements [aria-pressed="true"] {
    background: rgb(var(--tint) / 0.45);
  }
  .elements img {
    width: 1.4286rem;
    height: 1.4286rem;
    filter: invert(1);
  }
  .sections {
    position: relative;
    display: flex;
    padding: 0 0.5714rem;
  }
  .sections button {
    height: 2.8571rem;
    padding: 0 0.8571rem;
    border-radius: 0;
    background: none;
    box-shadow: none;
    font-size: 1rem;
    font-weight: 600;
    color: var(--foreground-quiet);
  }
  .sections button:hover {
    color: var(--foreground-color);
  }
  .sections [aria-selected="true"] {
    box-shadow: inset 0 -0.1429rem rgb(var(--tint, 255 255 255));
    color: var(--foreground-color);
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
    scrollbar-color: var(--scrollbar-thumb) transparent;
  }
  .body > :global(:not(.stage, .kit)) {
    flex: none;
  }
  /* The sizes the site's control takes from its page. */
  .build {
    --radius-md: 0.7143rem;
    --control-height: 2.7143rem;
    --control-transition: background-color 0.18s ease;
    --text-sm: 1rem;
  }
  /* Without the window's own button look. */
  .build :global(button) {
    height: auto;
  }
  .build :global(button:not(.segment-active, :hover)) {
    background: none;
  }
  h2 {
    color: var(--display-color);
  }
  h3 {
    margin-bottom: -0.5714rem;
    font-size: 1.0714rem;
  }
  .none {
    margin-top: 1.7143rem;
    text-align: center;
    color: var(--foreground-quiet);
  }
  .goal {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.5714rem;
    min-height: 4.8571rem;
    padding: 0.7143rem 1.4286rem;
    border-top: 1px solid var(--board-border-subtle);
  }
  .what {
    flex: 1;
    min-width: 0;
    display: grid;
    font-size: 0.9286rem;
    line-height: 1.4;
  }
  .what span {
    color: var(--foreground-quiet);
  }
  .what .added {
    color: var(--gain-strong);
  }
  .problem {
    color: var(--fix-strong);
  }
  .offline {
    max-width: 18.5714rem;
    font-size: 0.9286rem;
    text-align: right;
    color: var(--foreground-quiet);
  }
  .what strong {
    font-weight: 600;
  }
  .goal button {
    flex: none;
    height: 2.7143rem;
    padding: 0 1rem;
    border-radius: 0.7143rem;
    font-size: 1rem;
  }
  .goal button:not(.primary) {
    background: var(--control-fill);
    font-weight: 600;
  }
  .none button {
    margin-top: 0.8571rem;
  }
  .goal button:not(.primary):hover:enabled {
    background: var(--control-fill-hover);
  }
  /* Beside the tabs, to leave the card its height. */
  .wide .goal {
    margin-left: auto;
    max-width: 100%;
    height: 2.8571rem;
    min-height: 0;
    padding: 0 0.4286rem;
    border: 0;
  }
  .wide .what {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.7143rem;
  }
  .wide .offline {
    max-width: none;
  }
  .wide .goal button {
    height: 2.1429rem;
    padding: 0 0.7857rem;
    font-size: 0.9286rem;
  }
  @media (max-width: 640px) {
    .sections button { padding: 0 0.55rem; }
    .wide .goal { height: auto; padding-bottom: 0.4rem; }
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
