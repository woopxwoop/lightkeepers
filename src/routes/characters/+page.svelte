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
  import { beforeNavigate, goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useRosterDraft } from "#lib/app/roster-draft.svelte.js";
  import RosterSaveBar from "#lib/ui/components/RosterSaveBar.svelte";
  import { animationsEnabled } from "#lib/stores/preferences.js";
  import CharacterFilterBar from "#lib/ui/components/CharacterFilterBar.svelte";
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import { filterAndSortCharacters } from "#lib/characters/character-filter.js";
  import { characterListAction } from "#lib/characters/character-list-keys.js";
  import { CharacterListQuery } from "#lib/characters/character-list-query.svelte.js";
  import { elementColor } from "#lib/characters/element-colors.js";
  import { addressUrl, nextSearchPath } from "#lib/query-state.js";
  import { getElementIcon, ownedNameIds } from "#lib/utils.js";
  import { charactersOwned, hasSavedRoster } from "#lib/stores/roster.js";
  import { authClient } from "#lib/auth-client.js";
  import { needsRosterSetup } from "#lib/roster/roster-setup.js";
  import {
    closePick,
    openPick,
    replaceQuery,
    useArrivals,
  } from "#lib/ui/url-pick.js";
  import type { Character } from "#lib/definitions.js";
  import CharacterPane from "./CharacterPane.svelte";
  import { prefetchPaneData } from "./pane-data.js";
  import RosterEditBar from "./RosterEditBar.svelte";

  type PaneTab = "you" | "builds" | "analytics" | "skills";

  /** Card width per `.gallery` breakpoint (96% page width ÷ columns). */
  const CARD_SIZES =
    "(min-width: 1280px) 16vw, (min-width: 1024px) 19vw, (min-width: 768px) 24vw, 32vw";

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
    const next = nextSearchPath(addressUrl(page), { edit: editing ? "1" : null });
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

  const session = authClient.useSession();
  /** A first visit: the default roster already counts nearly everyone as owned. */
  let newcomer = $derived(
    needsRosterSetup({
      sessionPending: $session.isPending,
      hasSavedRoster: $hasSavedRoster,
      sessionData: $session.data,
    }),
  );

  // The draft lives only on this page. The browser's own dialog, because it
  // answers before a Back press goes through.
  beforeNavigate((nav) => {
    if (!roster.hasUnsavedChanges || roster.saving) return;
    if (nav.shallow || nav.to?.route.id === page.route.id) return;
    if (nav.type === "leave") nav.cancel();
    else if (!confirm("Leave without saving your roster changes?")) {
      nav.cancel();
    }
  });

  /** Cards per row as laid out right now, so ↑/↓ move by a whole row. */
  function columns(): number {
    if (!grid) return 1;
    return getComputedStyle(grid).gridTemplateColumns.split(" ").length;
  }

  function step(delta: number) {
    if (visible.length === 0) return;
    const at = visible.findIndex((c) => c.name_id === selected);
    const next =
      at === -1
        ? 0
        : Math.min(visible.length - 1, Math.max(0, at + delta));
    const id = visible[next].name_id;
    replaceQuery({ c: id });
    prefetchPaneData(visible[next + Math.sign(delta)]?.name_id ?? id);
    requestAnimationFrame(() =>
      document
        .getElementById(`card-${id}`)
        ?.scrollIntoView({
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
      !!document.querySelector('[aria-modal="true"], [role="listbox"]')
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

<PageShell class="browse gap-4 {$animationsEnabled ? '' : 'no-page-anim'}">
  <header class="page-head">
    <SectionTabs section="account" />
    <h1 class="page-title">Characters</h1>
    <p class="page-meta">Kits, builds, teams and usage</p>
  </header>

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
    />
    <RosterEditBar
      bind:editing
      bind:inView={editBarInView}
      shownCount={visible.length}
      {ownedCount}
      {newcomer}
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

    {#if visible.length === 0}
      <EmptyState message="No characters match." />
    {:else}
      <div class="gallery" class:editing bind:this={grid}>
        {#each visible as char (char.name_id)}
          {@const active = char.name_id === selected}
          {@const accent = elementColor(char.element, "var(--accent-1)")}
          {@const changed = char.isOwned !== savedOwned.has(char.name_id)}
          {#if editing}
            <button
              type="button"
              id="card-{char.name_id}"
              class="card"
              class:owned={char.isOwned}
              class:dimmed={!char.isOwned}
              aria-pressed={char.isOwned}
              aria-label="{char.name ?? char.name_id}: {char.isOwned
                ? 'owned'
                : 'not owned'}"
              style="--card-accent: {accent};"
              onclick={() => roster.setOwned(char.name_id, !char.isOwned)}
            >
              <span class="card-art"
                ><CharacterIcon
                  character={char}
                  zoom={0.68}
                  loading="lazy"
                  sizes={CARD_SIZES}
                /></span
              >
              <span class="card-shade" aria-hidden="true"></span>
              <span class="card-check" aria-hidden="true"
                >{char.isOwned ? "✓" : "+"}</span
              >
              {#if changed}
                <span class="card-badge card-change"
                  >{char.isOwned ? "Added" : "Removed"}</span
                >
              {/if}
              <span class="card-copy">
                <span class="card-name">{char.name ?? char.name_id}</span>
              </span>
            </button>
          {:else}
          <a
            id="card-{char.name_id}"
            class="card"
            class:active
            class:dimmed={!char.isOwned}
            href="?c={char.name_id}"
            aria-current={active ? "true" : undefined}
            style="--card-accent: {accent};"
            onclick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey) return;
              event.preventDefault();
              if (active) close();
              else open(char.name_id);
            }}
            onpointerenter={() => prefetchPaneData(char.name_id)}
            onfocus={() => prefetchPaneData(char.name_id)}
          >
            <!-- zoom 0.68 ≈ 1.35× crop: more of the art than the 2× icon crop. -->
            <span class="card-art"
              ><CharacterIcon
                character={char}
                zoom={0.68}
                loading="lazy"
                sizes={CARD_SIZES}
              /></span
            >
            <span class="card-shade" aria-hidden="true"></span>
            <!-- Your data: a corner badge, apart from the character facts below. -->
            {#if char.isOwned}
              <span class="card-badge"
                >{char.progress ? `C${char.progress.constellation}` : "Owned"}</span
              >
            {/if}
            <span class="card-copy">
              {#if char.element}
                <span
                  class="card-element"
                  role="img"
                  aria-label={char.element}
                  title={char.element}
                  style="--element-icon: url('{getElementIcon(char.element)}');"
                ></span>
              {/if}
              <span class="card-name">{char.name ?? char.name_id}</span>
            </span>
          </a>
          {/if}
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
{#if ((!editing || !editBarInView) && (roster.canSave || roster.saving || roster.savedVisible)) || roster.shownError}
  <!-- Own stacking layer: the bar's z-index alone sits under the drawer. -->
  <div class="save-layer">
    <RosterSaveBar
      saving={roster.saving}
      unsent={roster.unsent}
      canSave={roster.canSave}
      hasUnsavedChanges={roster.hasUnsavedChanges}
      savedVisible={roster.savedVisible}
      shownError={roster.shownError}
      changedCount={roster.changedCount}
      onCancel={roster.cancel}
      onSave={roster.save}
    />
  </div>
{/if}

<style>
  .save-layer {
    position: relative;
    z-index: 45;
  }

  .page-head {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .gallery {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-3);
  }

  @media (min-width: 768px) {
    .gallery {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  @media (min-width: 1024px) {
    .gallery {
      grid-template-columns: repeat(5, minmax(0, 1fr));
    }
  }

  @media (min-width: 1280px) {
    .gallery {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
  }

  .card {
    position: relative;
    display: block;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: color-mix(in srgb, var(--card-accent) 14%, var(--background-mid));
    text-decoration: none;
    transition:
      transform 160ms var(--control-ease),
      box-shadow 160ms var(--control-ease),
      opacity 160ms var(--control-ease);
  }

  .card:hover {
    transform: translateY(-2px);
  }

  .card.active {
    box-shadow: 0 0 0 2px var(--card-accent);
  }

  .card.dimmed {
    opacity: 0.5;
  }

  /* ── Edit roster mode ── */
  button.card {
    width: 100%;
    padding: 0;
    border: 0;
    cursor: pointer;
    text-align: left;
  }

  button.card:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  .editing .card.dimmed {
    opacity: 0.6;
    filter: grayscale(0.85);
  }

  .editing .card.dimmed :global(img) {
    filter: brightness(0.7);
  }

  .card.owned {
    box-shadow: 0 0 0 2px rgb(220 224 230 / 0.85);
  }

  .card-check {
    position: absolute;
    top: var(--space-2);
    left: var(--space-2);
    display: grid;
    place-items: center;
    width: 1.6rem;
    height: 1.6rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--background-color) 60%, transparent);
    color: var(--foreground-color);
    box-shadow: inset 0 0 0 1.5px rgb(220 224 230 / 0.6);
    font-size: var(--text-sm);
    font-weight: 800;
    backdrop-filter: blur(4px);
  }

  .card.owned .card-check {
    background: var(--foreground-color);
    color: var(--background-color);
    box-shadow: none;
  }

  .card-change {
    background: var(--foreground-color);
    color: var(--background-color);
  }

  .card.dimmed:hover,
  .card.dimmed.active {
    opacity: 0.85;
  }

  .card-art {
    display: block;
  }

  .card-shade {
    position: absolute;
    inset: auto 0 0;
    height: 46%;
    background: linear-gradient(
      180deg,
      transparent 0%,
      color-mix(in srgb, var(--background-color) 92%, transparent) 70%
    );
    pointer-events: none;
  }

  .card-copy {
    position: absolute;
    inset: auto var(--space-3) var(--space-3);
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .card-name {
    overflow: hidden;
    color: var(--foreground-color);
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* The emblem is a black silhouette: mask it and fill with the element colour. */
  .card-element {
    width: 1.1rem;
    height: 1.1rem;
    flex-shrink: 0;
    background: var(--card-accent);
    mask: var(--element-icon) center / contain no-repeat;
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.6));
  }

  .card-badge {
    position: absolute;
    top: var(--space-2);
    right: var(--space-2);
    padding: 0.15rem 0.45rem;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--background-color) 72%, transparent);
    color: var(--foreground-color);
    font-size: var(--text-xs);
    font-weight: 700;
    backdrop-filter: blur(4px);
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

  @media (prefers-reduced-motion: reduce) {
    .card {
      transition: none;
    }
  }

  :global(.page-shell.no-page-anim) {
    --sk-animation: none;
    --pulse-animation: none;
  }
</style>
