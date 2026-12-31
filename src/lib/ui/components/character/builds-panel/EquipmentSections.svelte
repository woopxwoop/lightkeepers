<script lang="ts">
  import { onMount } from "svelte";
  import WeaponTooltip from "#lib/ui/components/WeaponTooltip.svelte";
  import WeaponIcon from "#lib/ui/components/WeaponIcon.svelte";
  import ArtifactTooltip from "#lib/ui/components/ArtifactTooltip.svelte";
  import ArtifactIcon from "#lib/ui/components/ArtifactIcon.svelte";
  import TeammateLabel from "#lib/ui/components/TeammateLabel.svelte";
  import {
    loadArtifactGuides,
    weaponStars,
  } from "#lib/equipment/equipment-data.js";
  import {
    setPicks,
    setTeammate,
    teammateId,
    type ArtifactGuide,
    type Teammate,
  } from "#lib/roster/artifact-guides.js";
  import { useEquipmentData } from "#lib/equipment/equipment-data.svelte.js";
  import HoverTooltip from "#lib/ui/components/HoverTooltip.svelte";
  import SetPairHalves from "#lib/ui/components/SetPairHalves.svelte";
  import {
    fillHalves,
    marksGamePicks,
    setStandingNote,
    weaponPicks,
    type RecommendedSet,
  } from "#lib/characters/character-builds.js";
  import OneRowList from "#lib/ui/components/OneRowList.svelte";
  import type { CharacterIndex } from "#lib/types/investment.js";

  let {
    builds,
    elColor,
    goodKey,
  }: {
    builds: CharacterIndex;
    elColor: string;
    goodKey: string;
  } = $props();

  const equipment = useEquipmentData();

  let weapons = $derived.by(() => {
    void equipment.version;
    return weaponPicks(builds, (key) => weaponStars(key) ?? 0);
  });
  /** Usable weapons wait until every recommended one shows. */
  let allWeapons = $state(false);

  /** Adds sets and teammate labels; without them the rest still show. */
  let guides = $state.raw<ReadonlyMap<string, ArtifactGuide>>();
  onMount(() => {
    void loadArtifactGuides()
      .then((loaded) => (guides = loaded))
      .catch(() => {});
  });

  let sets = $derived(setPicks(builds, guides?.get(goodKey)));
  let marked = $derived(marksGamePicks(builds));
  let anyTeamSets = $derived(
    sets.filter((s) => !setTeammate(s) && !s.fallback),
  );
  let usableSets = $derived(sets.filter((s) => !setTeammate(s) && s.fallback));
  /** Sets that need a teammate or a reaction, apart from the rest. */
  let teammateGroups = $derived.by(() => {
    const groups = new Map<
      string,
      { needs: Teammate; sets: RecommendedSet[] }
    >();
    for (const set of sets) {
      const needs = setTeammate(set);
      if (!needs) continue;
      const id = teammateId(needs);
      const group = groups.get(id) ?? { needs, sets: [] };
      group.sets.push(set);
      groups.set(id, group);
    }
    return [...groups];
  });
</script>

{#snippet setTile(s: RecommendedSet)}
  {@const note = setStandingNote(s)}
  <button
    type="button"
    class="equip-tile relative group"
    class:game-pick={marked && s.inGame}
    class:usable={s.fallback}
  >
    {#if s.kind === "single"}
      <div class="equip-icon-wrap">
        <ArtifactIcon setKey={s.key} class="equip-icon" />
        {#if s.count}
          <div class="piece-badge">
            <span style:color={s.fallback ? null : elColor}>{s.count}pc</span>
          </div>
        {/if}
      </div>
      <ArtifactTooltip setKey={s.key} pieceCount={s.count ?? null} {note} />
    {:else}
      <div class="equip-icon-wrap pair-icons">
        {#each fillHalves(s.halves) ?? [] as key (key)}
          <ArtifactIcon setKey={key} class="equip-icon" />
        {/each}
        <div class="piece-badge">
          <span style:color={s.fallback ? null : elColor}>2pc + 2pc</span>
        </div>
      </div>
      <HoverTooltip class="max-w-64" label="2pc + 2pc">
        {#if note}
          <div class="tip-detail-text tip-detail-text--small">
            {note}
          </div>
        {/if}
        <SetPairHalves halves={s.halves} />
      </HoverTooltip>
    {/if}
  </button>
{/snippet}

{#snippet weaponTile(key: string, usable = false)}
  <button type="button" class="equip-tile relative group" class:usable>
    <div class="equip-icon-wrap">
      <WeaponIcon weaponKey={key} class="equip-icon" />
    </div>
    <WeaponTooltip weaponKey={key} />
  </button>
{/snippet}

{#snippet bestWeapon(key: string)}{@render weaponTile(key)}{/snippet}

<!-- Weapons and sets side by side; each list shows one row and expands on
     press ("+N · Show all") when it doesn't fit. -->
<section class="board-section equip-pair">
  <!-- The game recommends no weapons, so its picks alone have no such column. -->
  {#if weapons.best.length > 0 || !builds.game_build}
    <div class="equip-col tile-groups">
      <div class="main-group" style="--tiles: {weapons.best.length};">
        <h2 class="section-title">Weapons</h2>
        {#if weapons.best.length === 0}
          <p class="muted-note">No weapon data yet.</p>
        {:else}
          <OneRowList
            items={weapons.best}
            label="weapons"
            tile={bestWeapon}
            more={weapons.usable.length}
            bind:open={allWeapons}
          />
        {/if}
      </div>
      {#if weapons.usable.length > 0 && allWeapons}
        <div class="side-group">
          <h3 class="side-title">Also usable</h3>
          <div class="side-tiles">
            {#each weapons.usable as key (key)}
              {@render weaponTile(key, true)}
            {/each}
          </div>
        </div>
      {/if}
    </div>
  {/if}

  <div class="equip-col tile-groups">
    <div class="main-group" style="--tiles: {anyTeamSets.length};">
      <h2 class="section-title">Artifact sets</h2>
      {#if sets.length === 0}
        <p class="muted-note">No set data yet.</p>
      {:else}
        <OneRowList items={anyTeamSets} label="artifact sets" tile={setTile} />
      {/if}
    </div>
    {#each teammateGroups as [id, group] (id)}
      <div class="side-group">
        <h3 class="side-title"><TeammateLabel needs={group.needs} /></h3>
        <div class="side-tiles">
          {#each group.sets as set, i (i)}
            {@render setTile(set)}
          {/each}
        </div>
      </div>
    {/each}
    {#if usableSets.length > 0}
      <div class="side-group">
        <h3 class="side-title">Also usable</h3>
        <div class="side-tiles">
          {#each usableSets as set, i (i)}
            {@render setTile(set)}
          {/each}
        </div>
      </div>
    {/if}
  </div>
</section>

<style>
  .muted-note {
    font-size: var(--text-xs);
    color: var(--foreground-mid);
  }

  .equip-pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-5);
    align-items: start;
  }

  .equip-col {
    min-width: 0;
  }

  /* No weapons column: the sets get the whole row. */
  .equip-col:only-child {
    grid-column: 1 / -1;
  }

  @media (max-width: 640px) {
    .equip-pair {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
    }
  }

  /* Groups sit side by side with a divider, or stack when they don't fit. The
     divider hangs left of its group, so on a new line it's clipped away. */
  .tile-groups {
    --divider-gap: var(--space-5);
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4) calc(2 * var(--divider-gap));
    overflow-x: clip;
  }

  /* Sized for every tile, so the one-row list measures real free space. */
  .main-group {
    flex: 0 1 max(9rem, calc(var(--tiles) * 5rem - 0.5rem));
    min-width: 0;
  }

  .side-group {
    margin-left: calc(-1 * (var(--divider-gap) + var(--border-width)));
    padding-left: var(--divider-gap);
    border-left: var(--border-width) solid rgba(255, 255, 255, 0.14);
  }

  .side-title {
    display: flex;
    align-items: center;
    /* As tall as the section title, so the tiles beside it line up. */
    min-height: 1.5rem;
    margin-bottom: var(--space-3);
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--foreground-color);
  }

  .side-tiles {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .equip-tile {
    display: block;
    width: 4.5rem;
    padding: 0;
    background: var(--control-fill);
    color: inherit;
    cursor: inherit;
    overflow: hidden;
    border-radius: var(--radius-md);
    border: var(--border-width) solid transparent;
  }

  .equip-tile.game-pick {
    border-style: dotted;
    border-color: var(--display-mid);
  }

  /* Less recommended: dimmed, but the tooltip stays readable. */
  .usable .equip-icon-wrap :global(.equip-icon) {
    opacity: 0.55;
  }

  .equip-icon-wrap {
    width: 4.5rem;
    height: 4.5rem;
    position: relative;
  }

  .equip-icon-wrap :global(.equip-icon) {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* One set in each corner, so a pair reads as two sets in one tile. */
  .pair-icons :global(.equip-icon) {
    position: absolute;
    width: 62%;
    height: 62%;
  }

  .pair-icons :global(.equip-icon:nth-child(1)) {
    top: 0;
    left: 0;
  }

  .pair-icons :global(.equip-icon:nth-child(2)) {
    right: 0;
    bottom: 0.4rem;
  }

  .piece-badge {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    display: flex;
    justify-content: flex-end;
    padding: 1rem 0.35rem 0.35rem;
    background: linear-gradient(
      transparent,
      color-mix(in srgb, var(--background-color) 85%, transparent)
    );
    z-index: 10;
  }

  .piece-badge span {
    color: var(--foreground-mid);
    font-size: 0.65rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    line-height: 1.1;
  }
</style>
