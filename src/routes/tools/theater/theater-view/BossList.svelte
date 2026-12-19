<script lang="ts">
  /** The acts that always have the same boss. */
  import type { TheaterAct } from "#lib/types/theater.js";
  import EnemyIcons from "./EnemyIcons.svelte";
  import StageHints from "./StageHints.svelte";

  let { acts }: { acts: TheaterAct[] } = $props();

  let bosses = $derived(
    acts.flatMap(({ act, enemyLevel, stages }) => {
      const [stage] = stages;
      return stages.length === 1 && stage?.boss
        ? [{ act, enemyLevel, stage }]
        : [];
    }),
  );
</script>

{#if bosses.length > 0}
  <section class="panel" aria-labelledby="bosses-title">
    <h2 class="section-title" id="bosses-title">Bosses</h2>
    <ol class="bosses">
      {#each bosses as { act, enemyLevel, stage } (act)}
        <li class="boss">
          <EnemyIcons enemies={stage.enemies} large />
          <div class="text">
            <p class="meta-sub">Act {act} · Lv. {enemyLevel}</p>
            <p class="name">{stage.boss}</p>
            <StageHints {stage} />
          </div>
        </li>
      {/each}
    </ol>
  </section>
{/if}

<style>
  .panel {
    padding: var(--space-4);
    border: 1px solid var(--board-border-subtle);
    border-radius: var(--radius-lg);
    background: var(--surface-raised);
  }

  .bosses {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(24rem, 100%), 1fr));
    gap: var(--space-2);
    margin-top: var(--space-3);
  }

  .boss {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: 0.75rem;
    border-radius: var(--radius-md);
    background: var(--surface-quiet);
  }

  .boss > :global(.enemies) {
    flex: 0 0 3.5rem;
  }

  .text {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }

  .name {
    font-weight: 600;
    line-height: 1.25;
  }
</style>
