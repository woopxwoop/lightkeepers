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
    rankWeaponsByRarityAndTeams,
    recommendedSets,
    setNotes,
  } from "#lib/characters/character-builds.js";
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
</script>

<!-- Weapons and sets side by side; each list shows one row and expands on
     press ("+N · Show all") when it doesn't fit. -->
<section class="board-section equip-pair">
  <div class="equip-col">
    <h2 class="section-title">Weapons</h2>
    {#if rankedWeapons.length === 0}
      <p class="muted-note">No weapon data yet.</p>
    {:else}
      <OneRowList items={rankedWeapons} label="weapons">
        {#snippet tile(w)}
          <div class="equip-tile relative group">
            <div class="equip-icon-wrap">
              <WeaponIcon weaponKey={w.key} class="equip-icon" />
            </div>
            <WeaponTooltip weaponKey={w.key} />
          </div>
        {/snippet}
      </OneRowList>
    {/if}
  </div>

  <div class="equip-col">
    <h2 class="section-title">Artifact sets</h2>
    {#if sets.length === 0}
      <p class="muted-note">No set data yet.</p>
    {:else}
      <OneRowList items={sets} label="artifact sets">
        {#snippet tile(s)}
          <div class="equip-tile relative group">
            {#if s.kind === "single"}
              <div class="equip-icon-wrap">
                <ArtifactIcon setKey={s.key} class="equip-icon" />
                {#if s.count}
                  <div class="piece-badge">
                    <span style="color: {elColor};">{s.count}pc</span>
                  </div>
                {/if}
              </div>
              <ArtifactTooltip
                setKey={s.key}
                pieceCount={s.count ?? null}
                notes={setNotes(s)}
              />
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
                {#each setNotes(s) as note (note)}
                  <div class="tip-detail-text tip-detail-text--small">
                    {note}
                  </div>
                {/each}
                <SetPairHalves halves={s.halves} />
              </HoverTooltip>
            {/if}
          </div>
        {/snippet}
      </OneRowList>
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

  @media (max-width: 640px) {
    .equip-pair {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
    }
  }

  .equip-tile {
    width: 4.5rem;
    overflow: hidden;
    border-radius: var(--radius-md);
    border: var(--border-width) solid rgba(255, 255, 255, 0.14);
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
