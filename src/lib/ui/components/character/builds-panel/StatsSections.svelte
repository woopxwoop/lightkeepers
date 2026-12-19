<script lang="ts">
  import HoverTooltip from "#lib/ui/components/HoverTooltip.svelte";
  import {
    artifactSlotIconUrl,
    statIconUrl,
    translateStatKey,
  } from "#lib/utils.js";
  import {
    MAIN_STAT_SLOTS,
    marksGamePicks,
    mainStatPicks,
    IN_GAME_NOTE,
    substatOptions,
  } from "#lib/characters/character-builds.js";
  import { substatUsageLabel } from "#lib/characters/character-builds-panel.js";
  import type { CharacterIndex } from "#lib/types/investment.js";

  let {
    builds,
    elColor,
  }: {
    builds: CharacterIndex;
    elColor: string;
  } = $props();

  let recommendedSubstats = $derived(substatOptions(builds));
  let marked = $derived(marksGamePicks(builds));

  /** Short main-stat names for the one-line cards ("Hydro DMG Bonus" → "Hydro DMG"). */
  function mainStatName(key: string): string {
    return translateStatKey(key).replace(/ DMG Bonus$/, " DMG");
  }
</script>

<section class="board-section">
  <h2 class="section-title">Main stats</h2>
  <!-- One card per piece: the slot, then its stats best-first on one line. -->
  <div class="main-stats">
    {#each MAIN_STAT_SLOTS as slot}
      {@const stats = mainStatPicks(builds, slot.key)}
      <div class="main-stat-card">
        <h3 class="slot-label">
          <img
            src={artifactSlotIconUrl(slot.key)}
            alt=""
            class="main-stat-icon shrink-0"
            loading="lazy"
          />
          {slot.label}
        </h3>
        <p class="main-stat-value">
          {#if stats.length === 0}
            —
          {:else}
            {#each stats as { key, inGame }, i (key)}
              {#if i > 0}{" / "}{/if}
              {#if inGame}
                <button
                  type="button"
                  class="in-game group relative"
                  class:marked
                >
                  {mainStatName(key)}
                  <HoverTooltip class="max-w-56" label={mainStatName(key)}>
                    <div class="tip-detail-text font-medium">
                      {IN_GAME_NOTE}
                    </div>
                  </HoverTooltip>
                </button>
              {:else}
                {mainStatName(key)}
              {/if}
            {/each}
          {/if}
        </p>
      </div>
    {/each}
  </div>
</section>

<section class="board-section">
  <h2 class="section-title">Recommended substats</h2>
  {#if recommendedSubstats.length === 0}
    <p class="muted-note">No substat data yet.</p>
  {:else}
    <div class="substat-row">
      {#each recommendedSubstats as roll}
        {@const icon = statIconUrl(roll.key)}
        <button
          type="button"
          class="stat-chip group relative flex items-center justify-center"
          class:is-main={roll.matchesMain}
          class:game-pick={marked && roll.source === "game"}
          style={roll.matchesMain ? `border-color: ${elColor}` : undefined}
          aria-label={translateStatKey(roll.key)}
        >
          {#if icon}
            <img src={icon} alt="" class="stat-icon" loading="lazy" />
          {:else}
            <span class="stat-chip-fallback">
              {translateStatKey(roll.key)}
            </span>
          {/if}
          <HoverTooltip class="max-w-56" label={translateStatKey(roll.key)}>
            <div class="tip-detail-text font-medium">
              {translateStatKey(roll.key)}
            </div>
            {#if roll.matchesMain}
              <div
                class="tip-detail-text tip-detail-text--small mt-1 opacity-85"
              >
                Also a main on {roll.mainSlots.join(" / ")}
              </div>
            {/if}
            {#if roll.source === "game"}
              <div
                class="tip-detail-text tip-detail-text--small mt-1 opacity-85"
              >
                {IN_GAME_NOTE}
              </div>
            {/if}
            {#if roll.mean > 0}
              <div
                class="tip-detail-text tip-detail-text--small mt-1 opacity-85"
              >
                {substatUsageLabel(roll)}
              </div>
            {/if}
          </HoverTooltip>
        </button>
      {/each}
    </div>
  {/if}
</section>

<style>
  .slot-label {
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--foreground-mid);
    display: flex;
    align-items: center;
    gap: 0.35rem;
    margin: 0;
  }

  .muted-note {
    font-size: var(--text-xs);
    color: var(--foreground-mid);
  }

  .main-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-2);
  }

  .main-stat-card {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
    padding: 0.6rem 0.75rem;
    border-radius: var(--radius-md);
    background: rgb(255 255 255 / 0.04);
    box-shadow: inset 0 0 0 var(--border-width) rgb(255 255 255 / 0.1);
  }

  .main-stat-value {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--foreground-color);
  }

  .in-game {
    padding: 0;
    background: none;
    font: inherit;
    color: inherit;
  }

  .in-game.marked {
    text-decoration: underline dotted var(--foreground-mid);
    text-underline-offset: 0.2em;
  }

  @media (max-width: 30rem) {
    .main-stats {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .substat-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .stat-chip {
    width: 2.75rem;
    height: 2.75rem;
    padding: 0.55rem;
    border-radius: var(--radius-md);
    background: transparent;
    border: var(--border-width) solid rgba(255, 255, 255, 0.24);
    cursor: pointer;
  }

  /* Element-colored: a hairline is too thin to read as a highlight. */
  .stat-chip.is-main {
    border-width: 2px;
  }

  .stat-chip.game-pick {
    border-style: dotted;
    border-color: var(--foreground-mid);
  }

  .stat-chip-fallback {
    font-size: 0.65rem;
    padding: 0.15rem;
    text-align: center;
    line-height: 1.15;
    color: var(--foreground-mid);
  }

  .stat-icon {
    width: 100%;
    height: 100%;
  }

  .main-stat-icon {
    width: 0.95rem;
    height: 0.95rem;
  }
</style>
