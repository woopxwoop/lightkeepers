<script lang="ts">
  /** Top of an Abyss half card: label and mark, chamber tiles, the team. */
  import Team from "#lib/ui/components/Team.svelte";
  import SlotMarkTag from "#lib/ui/components/endgame-board/SlotMarkTag.svelte";
  import type { SlotMark } from "#lib/boards/board-pins.js";
  import type { AbyssAssignment } from "#lib/boards/solver.js";
  import type { AbyssEnemies, Character } from "#lib/definitions.js";
  import { getEnemyAsset } from "#lib/utils.js";

  let {
    slot,
    label,
    chambers,
    enemiesExpanded,
    assignment,
    mark,
    mapping,
  }: {
    slot: "top" | "bottom";
    label: string;
    chambers: AbyssEnemies["top"] | undefined;
    enemiesExpanded: boolean;
    assignment: AbyssAssignment | undefined;
    mark: SlotMark | undefined;
    mapping: Map<string, Character>;
  } = $props();
</script>

<div class="half-head">
  <h2 class="half-heading">{label}</h2>
  {#if mark}<SlotMarkTag {mark} />{/if}
</div>

<div
  id={`abyss-enemies-${slot}`}
  class="enemy-disclosure"
  class:enemy-disclosure-collapsed={!enemiesExpanded}
  aria-hidden={!enemiesExpanded}
>
  <div class="enemy-disclosure-inner">
    {#if chambers && chambers.length > 0}
      <div class="chambers">
        {#each chambers as chamber, index}
          <div class="chamber">
            <div class="chamber-enemies">
              {#each chamber.enemies.slice(0, 3) as enemy}
                {#if enemy.asset}
                  <img
                    src={getEnemyAsset(enemy.asset)}
                    alt={enemy.name}
                    title={enemy.name}
                    class="enemy-portrait"
                  />
                {/if}
              {/each}
            </div>
            <span class="chamber-id">12-{index + 1}</span>
          </div>
        {/each}
      </div>
    {:else}
      <p class="chamber-empty">No enemy data</p>
    {/if}
  </div>
</div>

<div class="team-block">
  {#if assignment}
    <Team
      team={assignment.team}
      {mapping}
      missingCharacters={assignment.missingCharacters}
      highlighted={mark?.movedIn ?? []}
    />
  {:else}
    <p class="panel-empty">No team available for this side</p>
  {/if}
</div>

<style>
  .half-head {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: 1.6rem;
    padding: 0.875rem 1rem 0;
  }

  .half-heading {
    margin: 0;
    font-family: var(--font-display);
    font-size: 0.8125rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--foreground-color);
  }

  .enemy-disclosure {
    display: grid;
    grid-template-rows: 1fr;
    opacity: 1;
    transition:
      grid-template-rows var(--control-duration) var(--control-ease),
      opacity var(--control-duration) var(--control-ease);
  }

  .enemy-disclosure-collapsed {
    grid-template-rows: 0fr;
    opacity: 0;
  }

  .enemy-disclosure-inner {
    min-height: 0;
    overflow: hidden;
  }

  .chambers {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.5rem;
    padding: 0.75rem 1rem 0;
  }

  .chamber {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    min-width: 0;
    padding: 0.5rem 0.25rem 0.375rem;
    border-radius: 0.625rem;
    background: rgb(255 255 255 / 0.04);
  }

  .chamber-enemies {
    display: flex;
    justify-content: center;
    gap: 0.25rem;
    min-width: 0;
  }

  .enemy-portrait {
    width: 3rem;
    height: 3rem;
    min-width: 0;
    object-fit: contain;
  }

  .chamber-id {
    font-family: var(--font-display);
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.1em;
    color: var(--foreground-mid);
  }

  .chamber-empty {
    margin: 0;
    padding: 0.75rem 1rem 0;
    font-size: var(--text-xs);
    color: var(--foreground-mid);
  }

  .team-block {
    padding: 0.75rem 1rem 0;
  }

  .panel-empty {
    margin: 0;
    padding: 1.5rem 0;
    text-align: center;
    font-size: var(--text-xs);
    color: var(--foreground-mid);
  }
</style>
