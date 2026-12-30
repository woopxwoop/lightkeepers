<script lang="ts">
  /** A team's headshots, with the Traveler's element. */
  import type { Fight } from "#lib/boards/battle-fights.js";
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";
  import ElementEmblem from "#lib/ui/components/ElementEmblem.svelte";
  import { battlesState, TRAVELER_ID } from "./battles-state.svelte.js";

  let { fight }: { fight: Pick<Fight, "team" | "travelerElement"> } = $props();

  const battles = battlesState();
</script>

<span class="team">
  {#each fight.team as id (id)}
    <span class="face">
      <CharacterIcon
        character={battles.character(id)}
        iconStyle="enka"
        loading="lazy"
      />
      {#if id === TRAVELER_ID && fight.travelerElement}
        <span class="element">
          <ElementEmblem element={fight.travelerElement} />
        </span>
      {/if}
    </span>
  {/each}
</span>

<style>
  .team {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, var(--face-size, 3.9rem)));
    gap: 0.2rem;
    min-width: 0;
  }

  .face {
    position: relative;
  }

  .element {
    position: absolute;
    right: 0.1rem;
    bottom: 0.1rem;
    display: flex;
    padding: 0.1rem;
    border-radius: 50%;
    background: rgb(0 0 0 / 0.65);
  }

  .team :global(.icon-root) {
    border-radius: var(--radius-md);
    background: rgb(255 255 255 / 0.07);
  }
</style>
