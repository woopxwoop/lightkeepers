<script lang="ts">
  /**
   * Read-only browse of GOOD weapons / artifacts already imported: an icon
   * grid with the picked item beside it (a bottom sheet on narrow screens).
   * Adding or editing pieces is out of scope — Roster gear equips from this bag.
   */
  import { page } from "$app/state";
  import { MediaQuery } from "svelte/reactivity";
  import { importPath } from "#lib/ui/nav-links.js";
  import { closePick, openPick, replaceQuery } from "#lib/ui/url-pick.js";
  import { authClient } from "#lib/auth-client.js";
  import {
    getRosterArtifactsCached,
    getRosterWeaponsCached,
    loadRosterArtifacts,
    loadRosterWeapons,
    rosterInventoryVersion,
  } from "#lib/app/roster-inventory.js";
  import type { InventoryArtifact, InventoryWeapon } from "#lib/definitions.js";
  import { weaponStars, weaponTypeOf } from "#lib/equipment/equipment-data.js";
  import { useEquipmentData } from "#lib/equipment/equipment-data.svelte.js";
  import {
    WEAPON_FILTER_TYPES,
    weaponFilterTypeLabel,
  } from "#lib/equipment/weapon-filter.js";
  import { addressUrl, readEnum } from "#lib/query-state.js";
  import { artifactSlotLabel } from "#lib/roster/artifact-audit.js";
  import {
    INVENTORY_PAGE_SIZE,
    INVENTORY_TABS,
    artifactRows,
    inventoryFilterRows,
    inventoryRequestedRow,
    weaponRows,
    type InventoryRow,
    type InventoryTab,
  } from "#lib/roster/inventory-view.js";
  import { INVENTORY_ARTIFACT_SLOTS } from "#lib/roster/roster-inventory.js";
  import { charactersOwned } from "#lib/stores/roster.js";
  import { artifactSlotIconUrl, buildGoodKeyMap } from "#lib/utils.js";
  import Button from "#lib/ui/components/Button.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import GetTheApp from "#lib/ui/components/GetTheApp.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import ModalSheet from "#lib/ui/components/ModalSheet.svelte";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import InventoryDetail from "./inventory-view/InventoryDetail.svelte";
  import InventoryFilters, {
    type FilterOption,
  } from "./inventory-view/InventoryFilters.svelte";
  import InventoryTile from "./inventory-view/InventoryTile.svelte";

  const session = authClient.useSession();
  const equipment = useEquipmentData();

  let weapons = $state.raw<InventoryWeapon[]>([]);
  let artifacts = $state.raw<InventoryArtifact[]>([]);
  let loading = $state(true);
  let loadError = $state("");

  $effect(() => {
    // Cache reread + network load after session resolves / auth changes.
    void $session.data;
    void $rosterInventoryVersion;
    const pending = $session.isPending;
    const cachedW = getRosterWeaponsCached();
    const cachedA = getRosterArtifactsCached();
    if (cachedW) weapons = cachedW;
    if (cachedA) artifacts = cachedA;
    if (pending) return;
    void refresh();
  });

  /** Only the newest refresh may show its rows. */
  let latest = 0;
  async function refresh() {
    const run = ++latest;
    loading = true;
    loadError = "";
    try {
      if ($session.data) {
        const [nextWeapons, nextArtifacts] = await Promise.all([
          loadRosterWeapons(),
          loadRosterArtifacts(),
        ]);
        if (run !== latest) return;
        weapons = nextWeapons;
        artifacts = nextArtifacts;
      } else {
        weapons = getRosterWeaponsCached() ?? [];
        artifacts = getRosterArtifactsCached() ?? [];
      }
    } catch (err) {
      if (run !== latest) return;
      console.error("Inventory load failed:", err);
      loadError = "Could not load inventory.";
      weapons = getRosterWeaponsCached() ?? [];
      artifacts = getRosterArtifactsCached() ?? [];
    } finally {
      if (run === latest) loading = false;
    }
  }

  let empty = $derived(weapons.length === 0 && artifacts.length === 0);

  const TAB_LABEL: Record<InventoryTab, string> = {
    artifacts: "Artifacts",
    weapons: "Weapons",
  };
  type GroupOption = { value: string; label: string; icon?: string };
  const GROUPS: Record<InventoryTab, GroupOption[]> = {
    artifacts: INVENTORY_ARTIFACT_SLOTS.map((slot) => ({
      value: slot,
      label: artifactSlotLabel(slot),
      icon: artifactSlotIconUrl(slot),
    })),
    weapons: WEAPON_FILTER_TYPES.map((type) => ({ value: type, label: type })),
  };

  /** Shallow navigations keep the address in `page.shallow`, not `page.url`. */
  let address = $derived(addressUrl(page));
  let tab = $derived(readEnum(address, "tab", INVENTORY_TABS, "artifacts"));
  let group = $derived.by(() => {
    const values = GROUPS[tab].map((option) => option.value);
    return readEnum(address, "show", values, "") || null;
  });
  let spareOnly = $derived(address.searchParams.get("spare") === "1");
  let requested = $derived(address.searchParams.get("item"));

  let rows = $derived.by((): InventoryRow[] => {
    if (tab === "artifacts") return artifactRows(artifacts);
    void equipment.version;
    return weaponRows(weapons, (key) => ({
      stars: weaponStars(key),
      type: weaponFilterTypeLabel(weaponTypeOf(key)),
    }));
  });
  let shownRows = $derived(inventoryFilterRows(rows, group, spareOnly));
  let filterOptions = $derived.by((): FilterOption[] => {
    const countable = inventoryFilterRows(rows, null, spareOnly);
    return [
      { value: null, label: "All", count: countable.length },
      ...GROUPS[tab].map((option) => ({
        ...option,
        count: countable.filter((row) => row.group === option.value).length,
      })),
    ];
  });

  /** Tiles mounted so far; starts over whenever the list changes. */
  let visible = $derived.by(() => {
    void tab;
    void group;
    void spareOnly;
    return INVENTORY_PAGE_SIZE;
  });

  /** Narrow screens get the grid alone; a pick opens the bottom sheet. */
  const narrow = new MediaQuery("max-width: 899px");
  let pickedRow = $derived(inventoryRequestedRow(shownRows, requested));
  /** Wide: the panel always shows something, the first item by default. */
  let selectedRow = $derived(
    pickedRow ?? (narrow.current ? null : (shownRows[0] ?? null)),
  );

  let goodKeyMap = $derived(buildGoodKeyMap($charactersOwned));

  function ownerOf(row: InventoryRow) {
    return row.item.location ? goodKeyMap.get(row.item.location) : undefined;
  }

  function pickTab(next: InventoryTab) {
    replaceQuery({
      tab: next === "artifacts" ? null : next,
      show: null,
      item: null,
    });
  }

  /** On a phone the pick is pushed, so Back closes the sheet. */
  function select(row: InventoryRow) {
    const pick = { item: String(row.id) };
    if (narrow.current) openPick(pick);
    else replaceQuery(pick);
  }

  function showMore() {
    visible += INVENTORY_PAGE_SIZE;
  }

  /** Loads the next tiles before the button scrolls into view. */
  function growOnScroll(node: HTMLElement) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) showMore();
      },
      { rootMargin: "600px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }
</script>

<PageShell class="gap-5">
  <header class="page-head" class:ruled={!empty}>
    <div class="page-head-text">
      <SectionTabs section="account" />
      <h1 class="sr-only">Inventory</h1>
      {#if !empty}<p class="page-meta">
          From your last GOOD file.
          <a class="text-link" href={importPath}>Import a new one</a>
        </p>{/if}
    </div>
    {#if !empty}
      <div class="tabs" role="group" aria-label="Item kind">
        {#each INVENTORY_TABS as id (id)}
          <button
            type="button"
            class="tab"
            aria-pressed={tab === id}
            onclick={() => pickTab(id)}
          >
            {TAB_LABEL[id]}
            <span class="tab-count">
              {id === "artifacts" ? artifacts.length : weapons.length}
            </span>
          </button>
        {/each}
      </div>
    {/if}
  </header>

  {#if loading && empty}
    <LoadingState message="Loading inventory…" />
  {:else if loadError && empty}
    <EmptyState message={loadError}>
      {#snippet action()}
        <Button variant="secondary" onclick={refresh}>Try again</Button>
      {/snippet}
    </EmptyState>
  {:else if empty}
    <EmptyState>
      <p>No weapons or artifacts imported yet.</p>
      {#if $session.data}
        <p>Log in to Genshin with the Lightkeepers Desktop App open.</p>
      {:else}
        <p>
          Sign in here, then log in to Genshin with the Lightkeepers Desktop App
          open.
        </p>
      {/if}
      {#snippet action()}
        <div class="empty-actions">
          <GetTheApp />
          <a class="text-link" href={importPath}
            >Upload a GOOD file in Settings</a
          >
        </div>
      {/snippet}
    </EmptyState>
  {:else}
    {#if loadError}
      <p class="load-error" role="status">{loadError}</p>
    {/if}

    <InventoryFilters
      options={filterOptions}
      value={group}
      {spareOnly}
      onpick={(value) => replaceQuery({ show: value, item: null })}
      onspare={() =>
        replaceQuery({ spare: spareOnly ? null : "1", item: null })}
    />

    {#if shownRows.length === 0}
      <EmptyState
        message={rows.length === 0
          ? `No ${tab} in your last import.`
          : `No ${tab} match these filters.`}
      />
    {:else}
      <div class="workspace">
        <div>
          <ul class="grid" aria-label={TAB_LABEL[tab]}>
            {#each shownRows.slice(0, visible) as row (`${row.kind}-${row.id}`)}
              <li>
                <InventoryTile
                  {row}
                  owner={ownerOf(row)}
                  selected={selectedRow?.id === row.id}
                  onselect={() => select(row)}
                />
              </li>
            {/each}
          </ul>
          {#if visible < shownRows.length}
            <!-- Re-created per step, so a button still in range loads again. -->
            {#key visible}
              <div class="more" {@attach growOnScroll}>
                <Button variant="secondary" onclick={showMore}>Show more</Button
                >
              </div>
            {/key}
          {/if}
        </div>

        {#if !narrow.current && selectedRow}
          <section class="pane" aria-label="Selected item">
            <InventoryDetail row={selectedRow} owner={ownerOf(selectedRow)} />
          </section>
        {/if}
      </div>
    {/if}
  {/if}
</PageShell>

{#if narrow.current}
  <ModalSheet
    open={pickedRow != null}
    onclose={() => closePick({ item: null })}
    size="bottom"
    openInUrl
    label="Selected item"
  >
    {#snippet head()}
      <span class="section-title">
        {pickedRow?.kind === "weapon" ? "Weapon" : "Artifact"}
      </span>
    {/snippet}
    {#if pickedRow}
      <InventoryDetail row={pickedRow} owner={ownerOf(pickedRow)} />
    {/if}
  </ModalSheet>
{/if}

<style>
  .empty-actions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
  }

  .page-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-3);
  }

  /* The section tabs need the full width on a phone. */
  .page-head-text {
    flex: 1 1 auto;
  }

  .page-head.ruled {
    padding-bottom: var(--space-4);
    border-bottom: var(--border-width) solid var(--board-border-subtle);
  }

  .tabs {
    display: inline-flex;
    gap: 0.25rem;
    padding: 0.25rem;
    border-radius: var(--radius-md);
    background: var(--control-fill);
  }

  .tab {
    flex: 1;
    min-height: 2.35rem;
    padding: 0 1rem;
    border: 0;
    border-radius: calc(var(--radius-md) - 2px);
    background: transparent;
    color: var(--foreground-mid);
    font-family: var(--font-display);
    font-size: var(--text-md);
    font-weight: 600;
    white-space: nowrap;
    transition: var(--control-transition);
  }

  .tab:hover {
    color: var(--foreground-color);
    background: var(--control-fill-hover);
  }

  /* ADR-0012: selected = cream fill, dark text. */
  .tab[aria-pressed="true"] {
    background: var(--display-color);
    color: var(--display-ink);
  }

  .tab-count {
    margin-left: 0.2rem;
    font-variant-numeric: tabular-nums;
    opacity: 0.75;
  }

  .load-error {
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .workspace {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(19rem, 23rem);
    align-items: start;
    gap: var(--space-5);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(5.75rem, 1fr));
    gap: 0.7rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .more {
    display: flex;
    justify-content: center;
    padding-top: var(--space-5);
  }

  /* Stays beside the grid, below the fixed nav; scrolls on its own if tall. */
  .pane {
    position: sticky;
    top: calc(var(--nav-height) + var(--space-4));
    max-height: calc(100dvh - var(--nav-height) - 2 * var(--space-4));
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--space-5);
    border-radius: var(--radius-lg);
    background: var(--surface-raised);
  }

  @media (max-width: 899px) {
    .workspace {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 640px) {
    .tabs {
      flex: 1 1 100%;
    }

    .tab {
      min-height: 2.75rem;
    }

    .grid {
      grid-template-columns: repeat(auto-fill, minmax(4.75rem, 1fr));
      gap: var(--space-2);
    }
  }
</style>
