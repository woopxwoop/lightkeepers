<script lang="ts">
  /** Lunar Mode's extra fights. */
  import type { TheaterArcana } from "#lib/types/theater.js";
  import ElementEmblem from "#lib/ui/components/ElementEmblem.svelte";
  import EnemyIcons from "./EnemyIcons.svelte";
  import StageHints from "./StageHints.svelte";

  let { arcana }: { arcana: TheaterArcana[] } = $props();
</script>

<section class="panel" aria-labelledby="arcana-title">
  <h2 class="section-title" id="arcana-title">Arcana Challenges</h2>
  <ul class="fights">
    {#each arcana as { enemyLevel, stage, hazard }, i (i)}
      <li class="fight">
        <p class="head">
          <!-- Every fight has the same name, so its hazard is the title. -->
          <span class="title">
            {#if hazard === "HP"}
              Constant HP loss
            {:else if hazard}
              <ElementEmblem element={hazard} />{hazard} bursts
            {:else}
              {stage.boss}
            {/if}
          </span>
          <span class="meta-sub">Lv. {enemyLevel}</span>
        </p>
        <EnemyIcons enemies={stage.enemies} large />
        <StageHints {stage} />
      </li>
    {/each}
  </ul>
</section>

<style>
  .panel {
    padding: var(--space-4);
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
    background: var(--surface-raised);
  }

  .fights {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(18rem, 100%), 1fr));
    gap: var(--space-2);
    margin-top: var(--space-3);
  }

  .fight {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--surface-quiet);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .title {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-weight: 600;
  }
</style>
