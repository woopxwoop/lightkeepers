<script lang="ts">
  /** A team's headshots. */
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";
  import { battlesState } from "./battles-state.svelte.js";

  let { team }: { team: number[] } = $props();

  const battles = battlesState();
</script>

<span class="team">
  {#each team as id (id)}
    <CharacterIcon
      character={battles.character(id)}
      iconStyle="enka"
      loading="lazy"
    />
  {/each}
</span>

<style>
  .team {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, var(--face-size, 3.9rem)));
    gap: 0.2rem;
    min-width: 0;
  }

  .team :global(.icon-root) {
    border-radius: var(--radius-md);
    background: rgb(255 255 255 / 0.07);
  }
</style>
