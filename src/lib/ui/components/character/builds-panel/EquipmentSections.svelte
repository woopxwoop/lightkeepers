<script lang="ts">
  import WeaponTooltip from "#lib/ui/components/WeaponTooltip.svelte";
  import WeaponIcon from "#lib/ui/components/WeaponIcon.svelte";
  import ArtifactTooltip from "#lib/ui/components/ArtifactTooltip.svelte";
  import ArtifactIcon from "#lib/ui/components/ArtifactIcon.svelte";
  import { weaponStars } from "#lib/equipment/equipment-data.js";
  import { useEquipmentData } from "#lib/equipment/equipment-data.svelte.js";
  import HoverTooltip from "#lib/ui/components/HoverTooltip.svelte";
  import SetPairHalves from "#lib/ui/components/SetPairHalves.svelte";
  import {
    fillHalves,
    marksGamePicks,
    rankWeaponsByRarityAndTeams,
    recommendedSets,
    setStandingNote,
    type RecommendedSet,
  } from "#lib/characters/character-builds.js";
  import { elementColor } from "#lib/characters/element-colors.js";
  import { getElementIcon } from "#lib/utils.js";
  import OneRowList from "#lib/ui/components/OneRowList.svelte";
  import type { CharacterIndex } from "#lib/types/investment.js";

  let {
    builds,
    elColor,
  }: {
    builds: CharacterIndex;
    elColor: string;
  } = $props();

  const equipment = useEquipmentData();

  /** Weapons: BT strength → teams → measured sigs → rarity → name. */
  let rankedWeapons = $derived.by(() => {
    void equipment.version;
    return rankWeaponsByRarityAndTeams(
      builds.weapons,
      (key) => weaponStars(key) ?? 0,
      builds.vertical_importance?.sig_weapons?.map((s) => s.key),
    );
  });

  let sets = $derived(recommendedSets(builds));
  let marked = $derived(marksGamePicks(builds));
  let anyTeamSets = $derived(sets.filter((s) => !s.needsElement));
  /** Sets that do nothing without an element in the team, apart from the rest. */
  let elementGroups = $derived(
    [...new Set(sets.flatMap((s) => s.needsElement ?? []))].map((element) => ({
      element,
      sets: sets.filter((s) => s.needsElement === element),
    })),
  );
</script>

{#snippet setTile(s: RecommendedSet)}
  {@const note = setStandingNote(s)}
  <button
    type="button"
    class="equip-tile relative group"
    class:game-pick={marked && s.inGame}
  >
    {#if s.kind === "single"}
      <div class="equip-icon-wrap">
        <ArtifactIcon setKey={s.key} class="equip-icon" />
        {#if s.count}
          <div class="piece-badge">
            <span style="color: {elColor};">{s.count}pc</span>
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
          <span style="color: {elColor};">2pc + 2pc</span>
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

<!-- Weapons and sets side by side; each list shows one row and expands on
     press ("+N · Show all") when it doesn't fit. -->
<section class="board-section equip-pair">
  <!-- The game recommends no weapons, so its picks alone have no such column. -->
  {#if rankedWeapons.length > 0 || !builds.game_build}
    <div class="equip-col">
      <h2 class="section-title">Weapons</h2>
      {#if rankedWeapons.length === 0}
        <p class="muted-note">No weapon data yet.</p>
      {:else}
        <OneRowList items={rankedWeapons} label="weapons">
          {#snippet tile(w)}
            <button type="button" class="equip-tile relative group">
              <div class="equip-icon-wrap">
                <WeaponIcon weaponKey={w.key} class="equip-icon" />
              </div>
              <WeaponTooltip weaponKey={w.key} />
            </button>
          {/snippet}
        </OneRowList>
      {/if}
    </div>
  {/if}

  <div class="equip-col set-groups">
    <div class="any-team" style="--tiles: {anyTeamSets.length};">
      <h2 class="section-title">Artifact sets</h2>
      {#if sets.length === 0}
        <p class="muted-note">No set data yet.</p>
      {:else}
        <OneRowList items={anyTeamSets} label="artifact sets" tile={setTile} />
      {/if}
    </div>
    {#each elementGroups as group (group.element)}
      <div class="element-team">
        <h3 class="element-title">
          <span
            class="element-icon"
            aria-hidden="true"
            style="--element-icon: url('{getElementIcon(
              group.element,
            )}'); --element-color: {elementColor(group.element)};"
          ></span>
          {group.element} teams
        </h3>
        <div class="element-tiles">
          {#each group.sets as set, i (i)}
            {@render setTile(set)}
          {/each}
        </div>
      </div>
    {/each}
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
  .set-groups {
    --divider-gap: var(--space-5);
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4) calc(2 * var(--divider-gap));
    overflow-x: clip;
  }

  /* Sized for every tile, so the one-row list measures real free space. */
  .any-team {
    flex: 0 1 max(9rem, calc(var(--tiles) * 5rem - 0.5rem));
    min-width: 0;
  }

  .element-team {
    margin-left: calc(-1 * (var(--divider-gap) + var(--border-width)));
    padding-left: var(--divider-gap);
    border-left: var(--border-width) solid rgba(255, 255, 255, 0.14);
  }

  .element-title {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    margin-bottom: var(--space-3);
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--foreground-color);
  }

  .element-icon {
    width: 1rem;
    height: 1rem;
    background: var(--element-color);
    mask: var(--element-icon) center / contain no-repeat;
  }

  .element-tiles {
    display: flex;
    gap: 0.5rem;
  }

  .equip-tile {
    display: block;
    width: 4.5rem;
    padding: 0;
    background: none;
    color: inherit;
    cursor: inherit;
    overflow: hidden;
    border-radius: var(--radius-md);
    border: var(--border-width) solid rgba(255, 255, 255, 0.14);
  }

  .equip-tile.game-pick {
    border-style: dotted;
    border-color: var(--foreground-mid);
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
    font-size: 0.65rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    line-height: 1.1;
  }
</style>
