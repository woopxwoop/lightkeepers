<script lang="ts">
  /**
   * + Character / + Weapon pick overlay used by Planner and the itinerary.
   */
  import { assetUrl } from "#lib/asset-urls.js";
  import type {
    CharacterOwned,
    CharacterPortraitRef,
  } from "#lib/definitions.js";
  import { weaponById } from "#lib/equipment/equipment-data.js";
  import { useEquipmentData } from "#lib/equipment/equipment-data.svelte.js";
  import type { OwnershipFilter } from "#lib/characters/character-filter.js";
  import type {
    UpgradeCostsCatalog,
    WeaponUpgradeCosts,
  } from "#lib/types/upgrade-costs.js";
  import { isOwnedNameId } from "#lib/utils.js";
  import CharacterFilterBar from "#lib/ui/components/CharacterFilterBar.svelte";
  import CharacterPortraitCard from "#lib/ui/components/CharacterPortraitCard.svelte";
  import PickModal from "#lib/ui/components/PickModal.svelte";
  import SegmentedControl from "#lib/ui/components/SegmentedControl.svelte";
  import Toggle from "#lib/ui/components/Toggle.svelte";
  import WeaponFilterBar from "#lib/ui/components/WeaponFilterBar.svelte";
  import {
    filterPlannerCharacterPickOptions,
    filterPlannerWeaponPickOptions,
    type PlannerPickOption,
  } from "#lib/planner/planner-goal-edits.js";
  import { defaultWeaponRarityFilter } from "#lib/equipment/weapon-filter.js";

  let {
    open = false,
    kind,
    catalog = null,
    options = [],
    query = $bindable(""),
    sortOwnedFirst = $bindable(true),
    ownedIds,
    roster = [],
    getCharacter,
    onKind,
    onClose,
    onChoose,
  }: {
    open?: boolean;
    kind: "character" | "weapon";
    catalog?: UpgradeCostsCatalog | null;
    options?: PlannerPickOption[];
    query?: string;
    sortOwnedFirst?: boolean;
    ownedIds: ReadonlySet<string>;
    /** Full roster rows for rarity / weapon-type chips. */
    roster?: readonly CharacterOwned[];
    getCharacter: (nameId: string) => CharacterPortraitRef | undefined;
    /** Shows a character / weapon switch, for an "Add a goal" that asks here. */
    onKind?: (kind: "character" | "weapon") => void;
    onClose: () => void;
    onChoose: (value: string) => void;
  } = $props();

  const KINDS = [
    { value: "character", label: "Character" },
    { value: "weapon", label: "Weapon" },
  ] as const;

  const equipment = useEquipmentData();

  let rarityFilter = $state(new Set<string>());
  let elementFilter = $state(new Set<string>());
  let weaponFilter = $state(new Set<string>());
  let ownershipFilter = $state<OwnershipFilter>("all");
  let charFiltersOpen = $state(false);

  let weaponRarityFilter = $state(defaultWeaponRarityFilter());
  let weaponTypeFilter = $state(new Set<string>());
  let weaponFiltersOpen = $state(false);

  $effect(() => {
    if (!open) return;
    void kind;
    rarityFilter = new Set();
    elementFilter = new Set();
    weaponFilter = new Set();
    ownershipFilter = "all";
    charFiltersOpen = false;
    weaponRarityFilter = defaultWeaponRarityFilter();
    weaponTypeFilter = new Set();
    weaponFiltersOpen = false;
  });

  let filteredOptions = $derived.by(() => {
    if (kind === "character") {
      return filterPlannerCharacterPickOptions(
        options,
        roster,
        catalog,
        ownedIds,
        {
          rarity: rarityFilter,
          elements: elementFilter,
          weapons: weaponFilter,
          ownership: ownershipFilter,
        },
      );
    }
    void equipment.version;
    return filterPlannerWeaponPickOptions(
      options,
      catalog,
      { rarity: weaponRarityFilter, types: weaponTypeFilter },
      (id) => {
        const w = weaponById.get(id);
        return w ? { stars: w.stars, weaponType: w.weaponType } : undefined;
      },
    );
  });

  let weaponByCatalogId = $derived.by(() => {
    const map = new Map<string, WeaponUpgradeCosts>();
    for (const w of catalog?.weapons ?? []) {
      map.set(String(w.id), w);
    }
    return map;
  });
</script>

<PickModal
  {open}
  title={onKind
    ? "Add goal"
    : kind === "character"
      ? "Add character"
      : "Add weapon"}
  searchPlaceholder={kind === "character"
    ? "Search character…"
    : "Search weapon…"}
  options={filteredOptions}
  art={kind === "weapon" ? "square" : "portrait"}
  bind:query
  {onClose}
  {onChoose}
>
  {#snippet toolbar()}
    {#if onKind}
      <SegmentedControl
        options={KINDS}
        aria-label="Kind of goal"
        bind:value={() => kind, onKind}
      />
    {:else if kind === "character"}
      {@render ownedFirst()}
    {/if}
  {/snippet}
  {#snippet filters()}
    {#if kind === "character"}
      <div class="character-filters">
        <CharacterFilterBar
          showSearch={false}
          showSort={false}
          bind:rarityFilter
          bind:elementFilter
          bind:weaponFilter
          bind:ownershipFilter
          bind:filtersOpen={charFiltersOpen}
        />
        {#if onKind}{@render ownedFirst()}{/if}
      </div>
    {:else}
      <WeaponFilterBar
        bind:rarityFilter={weaponRarityFilter}
        bind:typeFilter={weaponTypeFilter}
        bind:filtersOpen={weaponFiltersOpen}
      />
    {/if}
  {/snippet}
  {#snippet tile(opt)}
    {#if kind === "character"}
      <CharacterPortraitCard
        character={getCharacter(opt.value)}
        dimmed={sortOwnedFirst && !isOwnedNameId(opt.value, ownedIds)}
        tintBackground
      />
    {:else}
      {@const weapon = weaponByCatalogId.get(opt.value)}
      <div class="weapon-tile">
        {#if weapon}
          {@const src = assetUrl(weapon.icon)}
          {#if src}
            <img {src} alt="" loading="lazy" />
          {/if}
        {/if}
      </div>
    {/if}
  {/snippet}
</PickModal>

{#snippet ownedFirst()}
  <div class="owned-first">
    <span class="owned-first-label">Owned first</span>
    <Toggle bind:pressed={sortOwnedFirst} aria-label="Owned first" />
  </div>
{/snippet}

<style>
  .character-filters {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
  }

  .character-filters > :global(:first-child) {
    flex: 1;
    min-width: 0;
  }

  .owned-first {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .owned-first-label {
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--foreground-mid);
    user-select: none;
  }

  .weapon-tile {
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    background: var(--background-mid);
  }
</style>
