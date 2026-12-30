<script lang="ts">
  /**
   * Characters: a full-art grid where a card opens a drawer over the right
   * side instead of navigating (the full page stays at /characters/[slug]). The grid
   * keeps its scroll and filters; `?c=` names the open character. Clicking a
   * card pushes history (Back closes the drawer); arrow keys replace it so
   * stepping through twenty characters doesn't leave twenty Back presses.
   */
  import { untrack } from "svelte";
  import { fade, fly } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useRosterDraft } from "#lib/app/roster-draft.svelte.js";
  import { animationsEnabled } from "#lib/stores/preferences.js";
  import CharacterFilterBar from "#lib/ui/components/CharacterFilterBar.svelte";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import { filterAndSortCharacters } from "#lib/characters/character-filter.js";
  import { characterListAction } from "#lib/characters/character-list-keys.js";
  import { CharacterListQuery } from "./character-list-query.svelte.js";
  import { addressUrl, nextSearchPath } from "#lib/query-state.js";
  import { ownedNameIds } from "#lib/utils.js";
  import {
    rosterLoadFailed,
    charactersHydrated,
    charactersOwned,
    showRosterSetup,
  } from "#lib/stores/roster.js";
  import RosterLoadError from "#lib/ui/components/RosterLoadError.svelte";
  import {
    closePick,
    openPick,
    replaceQuery,
    useArrivals,
  } from "#lib/ui/url-pick.js";
  import type { Character } from "#lib/definitions.js";
  import CharacterCard from "./CharacterCard.svelte";
  import CharacterPane from "./CharacterPane.svelte";
  import { prefetchPaneData } from "./pane-data.js";
  import RosterDraftBar from "./RosterDraftBar.svelte";
  import RosterEditBar from "./RosterEditBar.svelte";
  import { confirmLeavingUnsaved } from "./unsaved-roster.js";

  type PaneTab = "you" | "builds" | "analytics" | "skills";

  /** Filters and sort, mirrored to the address bar. */
  const query = new CharacterListQuery();
  /** Survives switching characters: comparing Teams across characters is the point. */
  let paneTab = $state<PaneTab>("builds");
  let grid = $state<HTMLElement>();
  /** Edit roster mode: a card tap toggles ownership instead of opening it. */
  let editing = $state(page.url.searchParams.get("edit") === "1");
  /** The edit bar holds Save while on screen; scrolled away, the floating bar does. */
  let editBarInView = $state(true);

  let mapping = $derived(page.data.mapping as Map<string, Character>);
  let characters = $derived((page.data.characters ?? []) as Character[]);
  /**
   * The page's roster editor: the grid shows the draft (so unsaved edits are
   * visible), the drawer's You tab edits it, one save bar saves it.
   */
  const roster = useRosterDraft(() => characters);
  /** Shallow navigations keep the address in `page.shallow`, not `page.url`. */
  let selected = $derived(addressUrl(page).searchParams.get("c"));
  let motion = $derived($animationsEnabled ? 1 : 0);

  // Public character data is available even if the account read failed.
  let canBrowse = $derived(
    $charactersHydrated || (!editing && query.ownershipFilter === "all"),
  );
  let visible = $derived(
    filterAndSortCharacters(roster.draft, {
      search: query.search,
      rarity: query.rarityFilter,
      elements: query.elementFilter,
      weapons: query.weaponFilter,
      ownership: query.ownershipFilter,
      sortBy: query.sortBy,
      sortAsc: query.sortAsc,
    }),
  );

  let ownedCount = $derived(roster.draft.filter((c) => c.isOwned).length);
  /** Ownership as last saved, so edit mode can tag what this session changed. */
  let savedOwned = $derived(ownedNameIds($charactersOwned));

  const arrived = useArrivals();
  // `?edit=1` (the nav's Roster link) opens edit mode, including when the
  // link is followed from this page; the mode is mirrored back so a reload
  // keeps it.
  $effect(() => {
    const wanted = page.url.searchParams.get("edit") === "1";
    if (!arrived()) return;
    untrack(() => {
      if (wanted && !editing) editing = true;
    });
  });

  $effect(() => {
    const next = nextSearchPath(addressUrl(page), {
      edit: editing ? "1" : null,
    });
    if (next) goto(next, { shallow: true, replace: true, state: page.state });
  });

  // Entering the mode closes the drawer: a tap now edits, it doesn't open.
  $effect(() => {
    if (editing && selected) close();
  });

  /** With the drawer already open the pick swaps, so one Back still closes it. */
  function open(nameId: string) {
    if (selected) replaceQuery({ c: nameId });
    else openPick({ c: nameId });
  }

  function close() {
    closePick({ c: null });
  }

  confirmLeavingUnsaved(roster);

  /** Cards per row as laid out right now, so ↑/↓ move by a whole row. */
  function columns(): number {
    if (!grid) return 1;
    return getComputedStyle(grid).gridTemplateColumns.split(" ").length;
  }

  function step(delta: number) {
    if (visible.length === 0) return;
    const at = visible.findIndex((c) => c.name_id === selected);
    const next =
      at === -1 ? 0 : Math.min(visible.length - 1, Math.max(0, at + delta));
    const id = visible[next].name_id;
    replaceQuery({ c: id });
    prefetchPaneData(visible[next + Math.sign(delta)]?.name_id ?? id);
    requestAnimationFrame(() =>
      document.getElementById(`card-${id}`)?.scrollIntoView({
        block: "nearest",
        behavior: $animationsEnabled ? "smooth" : "auto",
      }),
    );
  }

  /** A field, or an open dialog or dropdown, gets the keys instead. */
  function keysTaken(target: EventTarget | null): boolean {
    return (
      (target instanceof Element &&
        !!target.closest("input, textarea, select, [contenteditable]")) ||
      !!document.querySelector(
        '[aria-modal="true"], [role="listbox"], [role="menu"]',
      )
    );
  }

  function onKeydown(event: KeyboardEvent) {
    const action = characterListAction(event, {
      editing,
      open: !!selected,
      keysTaken: keysTaken(event.target),
      columns,
    });
    if (!action) return;
    if (action.type === "stop-editing") editing = false;
    else if (action.type === "close") close();
    else {
      event.preventDefault();
      step(action.by);
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#snippet rosterControls()}
  <RosterEditBar
    bind:editing
    bind:inView={editBarInView}
    shownCount={visible.length}
    {ownedCount}
    newcomer={$showRosterSetup && !query.filtersOpen}
    totalCount={roster.draft.length}
    onAddShown={() =>
      roster.setOwnedMany(
        visible.map((c) => c.name_id),
        true,
      )}
    onRemoveShown={() =>
      roster.setOwnedMany(
        visible.map((c) => c.name_id),
        false,
      )}
    changedCount={roster.changedCount}
    saving={roster.saving}
    onSave={async () => {
      await roster.save();
      return !roster.shownError && !roster.hasUnsavedChanges;
    }}
    onCancel={roster.cancel}
  />
{/snippet}

<PageShell class="browse gap-4 {$animationsEnabled ? '' : 'no-page-anim'}">
  <SectionTabs section="account" />
  <h1 class="sr-only">Characters</h1>

  {#if !roster.hydrated}
    <LoadingState message="Loading characters…" />
  {:else}
    <CharacterFilterBar
      bind:search={query.search}
      bind:rarityFilter={query.rarityFilter}
      bind:elementFilter={query.elementFilter}
      bind:weaponFilter={query.weaponFilter}
      bind:ownershipFilter={query.ownershipFilter}
      bind:sortBy={query.sortBy}
      bind:sortAsc={query.sortAsc}
      bind:filtersOpen={query.filtersOpen}
      elementButtons
      end={$charactersHydrated ? rosterControls : undefined}
      endBelow={editing}
    />
    {#if !$charactersHydrated}
      {#if $rosterLoadFailed}<RosterLoadError />{:else}<LoadingState
          variant="pulse"
          message="Loading roster…"
        />{/if}
    {/if}

    {#if canBrowse && visible.length === 0}
      <EmptyState message="No characters match." />
    {:else if canBrowse}
      <div class="gallery" bind:this={grid}>
        {#each visible as char (char.name_id)}
          {@const active = char.name_id === selected}
          <CharacterCard
            character={char}
            {editing}
            {active}
            rosterKnown={$charactersHydrated}
            changed={char.isOwned !== savedOwned.has(char.name_id)}
            ontoggle={() => roster.setOwned(char.name_id, !char.isOwned)}
            onpick={() => (active ? close() : open(char.name_id))}
          />
        {/each}
      </div>
    {/if}
  {/if}
</PageShell>

{#if selected}
  <button
    type="button"
    class="drawer-backdrop"
    aria-label="Close character"
    tabindex="-1"
    onclick={close}
    transition:fade={{ duration: 180 * motion }}
  ></button>
  <div
    class="drawer"
    transition:fly={{ x: 48, duration: 260 * motion, easing: cubicOut }}
  >
    <CharacterPane
      nameId={selected}
      {mapping}
      bind:tab={paneTab}
      {roster}
      onclose={close}
    />
  </div>
{/if}

<!-- While editing, the edit bar owns Save/Cancel until it scrolls out of
     view; errors always show here. -->
{#if $charactersHydrated}
  <RosterDraftBar {roster} errorsOnly={editing && editBarInView} />
{/if}

<style>
  /* Characters in a row. `CARD_SIZES` in `CharacterCard` goes with these. */
  .gallery {
    --columns: 3;

    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    gap: var(--space-3);
  }

  @media (min-width: 768px) {
    .gallery {
      --columns: 4;
    }
  }

  @media (min-width: 1024px) {
    .gallery {
      --columns: 6;
    }
  }

  @media (min-width: 1280px) {
    .gallery {
      --columns: 8;
    }
  }

  /* Drawer: over the grid, not beside it, so the grid keeps its columns. */
  /* Both start under the nav bar so it stays clickable. */
  .drawer-backdrop {
    position: fixed;
    inset: var(--nav-height) 0 0;
    z-index: 40;
    background: color-mix(in srgb, var(--background-color) 45%, transparent);
    cursor: default;
  }

  .drawer {
    position: fixed;
    top: var(--nav-height);
    right: 0;
    bottom: 0;
    z-index: 41;
    /* ~55% of the screen: room for Teams' two-up grid; full width on phones. */
    width: clamp(min(35rem, 100vw), 55vw, 64rem);
    overflow-y: auto;
    overscroll-behavior: contain;
    box-shadow: -24px 0 48px rgba(0, 0, 0, 0.5);
  }

  :global(.page-shell.no-page-anim) {
    --sk-animation: none;
    --pulse-animation: none;
  }
</style>
