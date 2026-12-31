<script lang="ts">
  /**
   * The character view (ADR-0026): a splash header over You, Builds, Teams &
   * usage and Kit. The Characters drawer passes `onclose` and loads on the
   * client; `/characters/[slug]` passes `loaded` and shows it full width.
   */
  import { onMount } from "svelte";
  import { travelerBaseNameId } from "#lib/characters/traveler-kits.js";
  import { currentKitHash, onKitHashChange } from "#lib/characters/kit-hash.js";
  import { isBetaCharacter } from "#lib/characters/is-beta-character.js";
  import {
    DEFAULT_SIM_BASIS,
    type SimBasis,
  } from "#lib/boards/character-teams.js";
  import EmotePickerModal from "#lib/ui/components/EmotePickerModal.svelte";
  import CharacterHeroMenu from "#lib/ui/components/character/CharacterHeroMenu.svelte";
  import { charactersOwned } from "#lib/stores/roster.js";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import CharacterKitPanel from "#lib/ui/components/character/CharacterKitPanel.svelte";
  import CharacterAnalyticsPanel from "#lib/ui/components/character/CharacterAnalyticsPanel.svelte";
  import CharacterBuildsPanel from "#lib/ui/components/character/CharacterBuildsPanel.svelte";
  import { elementColor } from "#lib/characters/element-colors.js";
  import {
    buildGoodKeyMap,
    getCharacterGachaSplash,
    getElementIcon,
    weaponTypeLabel,
    getCrimsonWitchLinks,
    getNamecardUrl,
    getUiAssetUrl,
    ownedNameIds,
    simCharacterKey,
  } from "#lib/utils.js";
  import type { Character } from "#lib/definitions.js";
  import { loadPaneData, type PaneData } from "./pane-data.js";
  import YouPanel from "./YouPanel.svelte";
  import type { RosterDraft } from "#lib/app/roster-draft.svelte.js";

  type PaneTab = "you" | "builds" | "analytics" | "skills";

  let {
    nameId,
    mapping,
    tab = $bindable("builds"),
    roster,
    onclose,
    loaded,
    beta = false,
  }: {
    nameId: string;
    mapping: Map<string, Character>;
    tab?: PaneTab;
    roster: RosterDraft;
    /** The drawer's close; without it this is the full page. */
    onclose?: () => void;
    /** Data the server already loaded; otherwise fetched for `nameId`. */
    loaded?: PaneData;
    /** The kit came from the beta files. */
    beta?: boolean;
  } = $props();

  const TABS = [
    { value: "you" as const, label: "You" },
    { value: "builds" as const, label: "Builds" },
    { value: "analytics" as const, label: "Teams & usage" },
    { value: "skills" as const, label: "Kit" },
  ];

  let data = $derived(loaded ?? loadPaneData(nameId));
  let skillsElement = $state("");
  /** Kept here so stepping to another character stays on the same teams. */
  let teamsMode = $state<"stygian" | "abyss" | "simulated">("stygian");
  let simBasis = $state<SimBasis>(DEFAULT_SIM_BASIS);
  let emotePickerOpen = $state(false);
  /**
   * From the page's roster draft, so unsaved edits show here too. The roster
   * has one Traveler; `PlayerBoy-Anemo` is only a kit.
   */
  let rosterId = $derived(travelerBaseNameId(nameId));
  let character = $derived(roster.draft.find((c) => c.name_id === rosterId));
  /** The Traveler is the element picked in the You tab. */
  let element = $derived(character?.progress?.element ?? character?.element);
  let accent = $derived(elementColor(element, "var(--foreground-color)"));
  let goodKeyMap = $derived(buildGoodKeyMap($charactersOwned));
  let ownedNameIdsSet = $derived(ownedNameIds($charactersOwned));
  /** Known before the kit loads, so the header paints immediately. */
  let earlyNamecard = $derived(getNamecardUrl(nameId));
  let isBeta = $derived(
    beta ||
      (!!character &&
        isBetaCharacter(character.name_id, character.released_at)),
  );

  // A `#kit-…` link opens Kit from any tab; the Kit panel scrolls to it.
  onMount(() => {
    if (currentKitHash()) tab = "skills";
    return onKitHashChange(() => (tab = "skills"));
  });

  /**
   * Arrow keys move between tabs on the full page. In the drawer they step
   * through the characters instead, so every tab stays a Tab stop there.
   */
  function onTabKeydown(event: KeyboardEvent, index: number) {
    const next = {
      ArrowRight: (index + 1) % TABS.length,
      ArrowLeft: (index - 1 + TABS.length) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    }[event.key];
    if (onclose || next === undefined) return;
    event.preventDefault();
    tab = TABS[next].value;
    document.getElementById(`tab-${tab}`)?.focus();
  }
</script>

{#snippet header(name: string, title: string, namecard: string)}
  <!-- The art spans the whole .pane-top (header + tab row) and darkens
       down to the body border, so the tabs sit on it instead of cutting it. -->
  <div class="hero-art" aria-hidden="true">
    <!-- Namecards only exist at 840×400, so they're a soft backdrop; the
         2048px wish splash (transparent cutout) carries the detail. -->
    <div class="hero-bg" style="background-image: url('{namecard}');"></div>
    <div
      class="hero-splash"
      style={nameId
        ? `background-image: url('${getCharacterGachaSplash(nameId)}');`
        : undefined}
    ></div>
    <div class="hero-shade"></div>
  </div>
  <header class="hero">
    <div class="hero-body">
      <div class="hero-copy">
        <svelte:element this={onclose ? "h2" : "h1"} class="hero-name"
          >{name}{#if isBeta}<span class="hero-beta">BETA</span
            >{/if}</svelte:element
        >
        {#if title}<p class="hero-eyebrow">{title}</p>{/if}
        <!-- Character facts only; the user's own data lives in the You tab. -->
        {#if character}
          <p class="hero-facts">
            {#if element}
              <span
                class="hero-element"
                aria-hidden="true"
                style="--element-icon: url('{getElementIcon(element)}');"
              ></span>
              {element}
            {/if}
            {#if character.weapon_type}
              <span class="hero-sep" aria-hidden="true">·</span>
              {weaponTypeLabel(character.weapon_type)}
            {/if}
            {#if character.rarity}
              <span class="hero-sep" aria-hidden="true">·</span>
              <span aria-label="{character.rarity} star"
                >{"★".repeat(character.rarity)}</span
              >
            {/if}
          </p>
        {/if}
      </div>
    </div>
  </header>
{/snippet}

<svelte:element
  this={onclose ? "aside" : "section"}
  class="pane"
  class:full={!onclose}
  style="--pane-accent: {accent};"
  aria-label="Character"
>
  <!-- Outside .pane-top so it can stick: it stays put while the header
       scrolls away and ends up level with the stuck tab row. -->
  {#if onclose}
    <button type="button" class="pane-close" onclick={onclose}>
      <span class="sr-only">Close</span>✕
    </button>
  {/if}
  {#await data}
    <div class="pane-top">
      {@render header(character?.name ?? nameId, "", earlyNamecard)}
    </div>
    <LoadingState message="Loading {character?.name ?? nameId}…" />
  {:then { kit, builds: rawBuilds, buildsUnavailable, travelerKits }}
    {@const summaryStale = rawBuilds?.upToDate === false}
    {@const builds = summaryStale ? null : rawBuilds}
    {@const goodKey = simCharacterKey(kit)}
    {@const crimsonWitchLinks = getCrimsonWitchLinks(kit.name, {
      isTraveler: kit.is_traveler,
      element: kit.element,
    })}
    <div class="pane-top">
      {@render header(
        kit.name,
        kit.title || "Character",
        getUiAssetUrl(kit.assets.namecard),
      )}
      <div class="pane-menu">
        <CharacterHeroMenu
          {kit}
          {crimsonWitchLinks}
          onChooseEmote={character ? () => (emotePickerOpen = true) : undefined}
        />
      </div>

      <div class="pane-tabs">
        <!-- Quiet underline tabs: the header art is the focal point, not the nav. -->
        <div
          class="pane-tablist"
          role="tablist"
          aria-label="Character sections"
        >
          {#each TABS as option, index (option.value)}
            <button
              type="button"
              role="tab"
              class="pane-tab"
              id="tab-{option.value}"
              aria-selected={tab === option.value}
              aria-controls={tab === option.value
                ? `tabpanel-${option.value}`
                : undefined}
              tabindex={onclose || tab === option.value ? 0 : -1}
              onkeydown={(event) => onTabKeydown(event, index)}
              onclick={() => (tab = option.value)}>{option.label}</button
            >
          {/each}
        </div>
        {#if onclose}
          <a
            class="text-link pane-open"
            href="/characters/{kit.name_id}"
            aria-label="Open {kit.name}'s full page"
            title="Full page"
            ><span class="pane-open-word">Full page&nbsp;</span>↗</a
          >
        {/if}
      </div>
    </div>

    <div class="pane-body">
      {#if tab === "you"}
        <YouPanel {character} name={kit.name} {roster} />
      {:else if tab === "skills"}
        <CharacterKitPanel
          {kit}
          {travelerKits}
          bind:skillsElement
          onNeedSkillsTab={() => (tab = "skills")}
        />
      {:else if tab === "analytics"}
        <CharacterAnalyticsPanel
          nameId={kit.name_id}
          characterName={kit.name}
          {mapping}
          {ownedNameIdsSet}
          {goodKey}
          bind:mode={teamsMode}
          bind:simBasis
        />
      {:else}
        <CharacterBuildsPanel
          {kit}
          {builds}
          {summaryStale}
          {buildsUnavailable}
          elColor={accent}
          {goodKey}
          {goodKeyMap}
          {crimsonWitchLinks}
        />
      {/if}
    </div>
  {:catch}
    {@render header(character?.name ?? nameId, "", earlyNamecard)}
    <EmptyState
      message="Couldn't load this character. Try selecting it again."
    />
  {/await}
</svelte:element>

<EmotePickerModal
  open={emotePickerOpen}
  {nameId}
  onClose={() => (emotePickerOpen = false)}
/>

<style>
  .pane {
    --pane-hero-height: 12.5rem;
    --pane-tabs-height: 2.875rem;
    display: flex;
    flex-direction: column;
    min-height: 100%;
    border-left: var(--border-width) solid rgba(255, 255, 255, 0.18);
    background: var(--background-mid);
  }

  /* The page scrolls here, not the drawer: sticky parts clear the nav bar. */
  .pane.full {
    --pane-sticky-top: var(--nav-height);
    --pane-hero-height: 15rem;
    min-height: 0;
    border: var(--border-width) solid rgba(255, 255, 255, 0.14);
    border-radius: var(--radius-lg);
  }

  .pane.full .pane-top {
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  }

  /* Sticks with only the tab row showing: the header scrolls up under the
     nav, the tabs stay (their art shade is opaque by then). */
  .pane-top {
    position: sticky;
    top: calc(var(--pane-sticky-top, 0px) - var(--pane-hero-height));
    z-index: 3;
    flex-shrink: 0;
    overflow: hidden;
    isolation: isolate;
  }

  .hero-art {
    position: absolute;
    inset: 0;
    z-index: -1;
  }

  .hero {
    height: var(--pane-hero-height);
    display: flex;
    align-items: flex-end;
    padding: 0 var(--space-6) var(--space-5);
  }

  .hero-bg {
    position: absolute;
    inset: -12px;
    background-size: cover;
    background-position: center;
    opacity: 0.45;
    filter: blur(6px) saturate(1.1);
  }

  /* Splash is 2:1 with the figure centred; scale up and pin it right so the
     upper body fills the header beside the name. */
  .hero-splash {
    position: absolute;
    inset: 0;
    background-repeat: no-repeat;
    /* Figure kept at its full size (34rem tall) while the header is short:
       the box crops to head and torso, the legs fall below the fade. */
    background-size: auto 34rem;
    /* x: a percentage lines up that point of the image with the same point
       of the header at any width; ~62% keeps the figure right of the name on
       desktop and centred on phones. y: a fixed offset so the crop stays on
       the upper body whatever the header height. */
    background-position: 62% -3.5rem;
  }

  .hero-shade {
    position: absolute;
    inset: 0;
    background:
      linear-gradient(
        90deg,
        color-mix(in srgb, var(--background-mid) 70%, transparent) 0%,
        transparent 55%
      ),
      /* Darkens steadily through the tab row and reaches the body colour
         exactly at its bottom border. */
      linear-gradient(
          180deg,
          transparent 35%,
          color-mix(in srgb, var(--background-mid) 75%, transparent) 72%,
          var(--background-mid) 100%
        );
  }

  .hero-body {
    display: flex;
    align-items: flex-end;
    gap: var(--space-4);
  }

  .hero-copy {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
    padding-bottom: 0.25rem;
  }

  .hero-name {
    color: var(--display-color);
    font-family: var(--font-display);
    font-size: clamp(1.75rem, 3vw, 2.25rem);
    font-weight: 600;
    line-height: 1;
  }

  .hero-beta {
    margin-left: var(--space-2);
    padding: 0.2rem 0.45rem;
    border-radius: var(--radius-pill);
    background: var(--display-color);
    color: var(--display-ink);
    font-size: var(--text-xs);
    font-weight: 700;
    vertical-align: middle;
  }

  .hero-eyebrow {
    color: var(--pane-accent);
    font-size: var(--text-xs);
    font-weight: 700;
  }

  .hero-element {
    display: inline-block;
    width: 1rem;
    height: 1rem;
    vertical-align: -0.2rem;
    background: var(--pane-accent);
    mask: var(--element-icon) center / contain no-repeat;
  }

  .hero-sep {
    margin-inline: 0.3rem;
    opacity: 0.6;
  }

  .hero-facts {
    color: var(--foreground-mid);
    font-size: var(--text-sm);
  }

  .pane-menu {
    position: absolute;
    top: var(--space-4);
    right: calc(var(--space-4) + 2.5rem);
  }

  .full .pane-menu {
    right: var(--space-4);
  }

  /* Beside ✕ it takes the same quiet look: no box, a shadow on the art. */
  .pane-menu :global(.action-trigger:not(:hover, .open)) {
    border-color: transparent;
    background: transparent;
    filter: drop-shadow(0 1px 4px rgb(0 0 0 / 0.8));
  }

  .pane-close {
    position: sticky;
    /* Centred on the stuck tab row (--pane-tabs-height). */
    top: calc((var(--pane-tabs-height) - 2.25rem) / 2);
    z-index: 4;
    align-self: flex-end;
    flex-shrink: 0;
    margin: var(--space-4) var(--space-4) calc(-2.25rem - var(--space-4)) 0;
    display: grid;
    place-items: center;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: var(--radius-sm);
    color: var(--foreground-color);
    font-size: 1.1rem;
    /* No outline or disc (ADR-0012); a shadow keeps the ✕ legible on art. */
    text-shadow: 0 1px 6px rgb(0 0 0 / 0.8);
    transition: var(--control-transition);
  }

  .pane-close:hover {
    background: var(--control-fill-hover);
  }

  .pane-close:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  .pane-tabs {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: var(--pane-tabs-height);
    box-sizing: border-box;
    /* Right side leaves room for the stuck ✕. */
    padding: 0 calc(var(--space-4) + 2.75rem) 0 var(--space-6);
    border-bottom: var(--border-width) solid rgba(255, 255, 255, 0.14);
  }

  .full .pane-tabs {
    padding-right: var(--space-6);
  }

  .pane-tablist {
    display: flex;
    gap: var(--space-1);
    min-width: 0;
    margin-left: calc(-1 * var(--space-3));
    /* Phones: the tabs scroll sideways instead of pushing the drawer wider. */
    overflow-x: auto;
    scrollbar-width: none;
  }

  .pane-tab {
    flex-shrink: 0;
  }

  .pane-tab {
    padding: 0.7rem var(--space-3) 0.6rem;
    border-bottom: 2px solid transparent;
    color: var(--foreground-mid);
    font-size: var(--text-sm);
    font-weight: 600;
    transition: var(--control-transition);
  }

  .pane-tab:hover {
    color: var(--foreground-color);
  }

  .pane-tab[aria-selected="true"] {
    border-bottom-color: var(--pane-accent);
    color: var(--foreground-color);
  }

  .pane-tab:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  /* Phones: tighter tabs and an arrow-only "Full page" so all four tabs fit
     beside it without scrolling. */
  @media (max-width: 30rem) {
    .pane-tabs {
      padding-left: var(--space-4);
    }

    .pane-tablist {
      gap: 0;
    }

    .pane-tab {
      padding-inline: var(--space-2);
    }

    .pane-open-word {
      display: none;
    }

    .pane-open {
      font-size: var(--text-lg);
      text-decoration: none;
    }
  }

  .pane-open {
    font-size: var(--text-xs);
    white-space: nowrap;
  }

  .pane-body {
    /* Keep badges and other panel layers below the sticky tabs. */
    isolation: isolate;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
</style>
