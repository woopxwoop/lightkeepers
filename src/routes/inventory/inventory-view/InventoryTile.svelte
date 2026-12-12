<script lang="ts">
  /** One bag item in the grid: art, level, main stat and who wears it. */
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";
  import WeaponIcon from "#lib/ui/components/WeaponIcon.svelte";
  import type { CharacterPortraitRef } from "#lib/definitions.js";
  import { artifactMainStatText } from "#lib/equipment/build-stat-display.js";
  import {
    artifactPieceIconSrc,
    artifactSetName,
    weaponName,
  } from "#lib/equipment/equipment-data.js";
  import { useEquipmentData } from "#lib/equipment/equipment-data.svelte.js";
  import { artifactSlotLabel } from "#lib/roster/artifact-audit.js";
  import type { InventoryRow } from "#lib/roster/inventory-view.js";
  import { statIconUrl, translateStatKey } from "#lib/utils.js";

  let {
    row,
    owner,
    selected,
    onselect,
  }: {
    row: InventoryRow;
    owner: CharacterPortraitRef | undefined;
    selected: boolean;
    onselect: () => void;
  } = $props();

  const equipment = useEquipmentData({ baseStats: true });

  let rarity = $derived(row.kind === "artifact" ? row.item.rarity : row.stars);
  let mainStat = $derived.by(() => {
    void equipment.version;
    return row.kind === "artifact" ? artifactMainStatText(row.item) : "";
  });
  let pieceIcon = $derived.by(() => {
    void equipment.version;
    return row.kind === "artifact"
      ? artifactPieceIconSrc(row.item.setKey, row.item.slotKey)
      : null;
  });
  let label = $derived.by(() => {
    void equipment.version;
    const parts =
      row.kind === "artifact"
        ? [
            artifactSetName(row.item.setKey) ?? row.item.setKey,
            artifactSlotLabel(row.item.slotKey),
            `+${row.item.level}`,
            `${translateStatKey(row.item.mainStatKey)} ${mainStat}`,
          ]
        : [
            weaponName(row.item.key) ?? row.item.key,
            `level ${row.item.level}`,
            `refinement ${row.item.refinement}`,
          ];
    if (row.item.location) {
      parts.push(`equipped on ${owner?.name ?? row.item.location}`);
    }
    return parts.join(", ");
  });
</script>

<button
  type="button"
  class="tile"
  class:selected
  data-rarity={rarity}
  aria-label={label}
  aria-pressed={selected}
  onclick={onselect}
>
  <span class="art">
    {#if row.kind === "weapon"}
      <WeaponIcon weaponKey={row.item.key} alt="" />
    {:else if pieceIcon}
      <img src={pieceIcon} alt="" loading="lazy" />
    {/if}
  </span>
  <span class="caption">
    {#if row.kind === "weapon"}
      Lv {row.item.level}
    {:else}
      {@const statIcon = statIconUrl(row.item.mainStatKey)}
      {#if statIcon}
        <img class="stat-icon" src={statIcon} alt="" loading="lazy" />
      {/if}
      {mainStat}
    {/if}
  </span>
  <span class="corner">
    {row.kind === "weapon" ? `R${row.item.refinement}` : `+${row.item.level}`}
  </span>
  {#if owner}
    <span class="owner" aria-hidden="true">
      <CharacterIcon character={owner} iconStyle="enka" loading="lazy" />
    </span>
  {/if}
</button>

<style>
  .tile {
    --rarity: var(--data-2);
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
    width: 100%;
    min-width: 0;
    padding: 0.65rem 0.35rem 0.7rem;
    border: 0;
    border-radius: var(--radius-lg);
    overflow: hidden;
    background: var(--surface-raised);
    color: var(--foreground-color);
    font: inherit;
    transition: var(--control-transition);
  }

  .tile[data-rarity="5"] {
    --rarity: var(--accent-1);
  }

  .tile[data-rarity="4"] {
    --rarity: #a98bd6;
  }

  .tile[data-rarity="3"] {
    --rarity: var(--data-1);
  }

  .tile::after {
    content: "";
    position: absolute;
    inset: auto 0 0;
    height: 3px;
    background: var(--rarity);
  }

  .tile:hover {
    background: var(--surface-inset);
  }

  .tile.selected {
    background: var(--surface-selected);
    box-shadow: inset 0 0 0 2px var(--foreground-color);
  }

  .tile:focus-visible {
    outline: 2px solid var(--foreground-color);
    outline-offset: 2px;
  }

  .art {
    display: block;
    width: min(4.25rem, 100%);
    aspect-ratio: 1;
  }

  .art :global(img) {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .caption {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    min-height: 1.2em;
    font-size: var(--text-sm);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .caption .stat-icon {
    width: 0.9rem;
    height: 0.9rem;
  }

  .corner {
    position: absolute;
    top: 0.35rem;
    left: 0.45rem;
    font-size: var(--text-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--foreground-mid);
  }

  .owner {
    position: absolute;
    top: 0.3rem;
    right: 0.3rem;
    width: 1.65rem;
    height: 1.65rem;
    border-radius: 50%;
    overflow: hidden;
    background: var(--surface-selected);
  }
</style>
