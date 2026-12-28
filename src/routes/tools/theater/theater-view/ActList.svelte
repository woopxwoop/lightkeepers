<script lang="ts">
  /**
   * Every act with its possible stages. Phones open them with a tap, unless
   * there is only one.
   */
  import type { TheaterAct } from "#lib/types/theater.js";
  import EnemyIcons from "./EnemyIcons.svelte";
  import StageHints from "./StageHints.svelte";

  let { acts }: { acts: TheaterAct[] } = $props();

  let open = $state<Record<number, boolean>>({});
</script>

<section class="panel" aria-labelledby="acts-title">
  <h2 class="section-title" id="acts-title">Acts</h2>
  <ol class="acts">
    {#each acts as { act, enemyLevel, stages } (act)}
      <li class="act">
        <span class="number">
          <strong>{act}</strong>
          <span class="meta-sub">Lv. {enemyLevel}</span>
        </span>
        {#if stages.length > 1}
          <button
            type="button"
            class="toggle"
            aria-expanded={open[act] ?? false}
            onclick={() => (open[act] = !open[act])}
            ><span>{stages.length} possible stages</span>
            <span class="chevron" aria-hidden="true"></span></button
          >
        {/if}
        <ul
          class="stages"
          class:single={stages.length === 1}
          class:open={open[act]}
        >
          {#each stages as stage, i (i)}
            <li class="stage" class:boss={stage.boss}>
              <EnemyIcons enemies={stage.enemies} large={!!stage.boss} />
              {#if stage.boss}
                <div class="text">
                  <p class="name">{stage.boss}</p>
                  <StageHints {stage} />
                </div>
              {:else}
                <StageHints {stage} />
              {/if}
            </li>
          {/each}
        </ul>
      </li>
    {/each}
  </ol>
</section>

<style>
  .panel {
    padding: var(--space-4);
    border: 1px solid var(--board-border-subtle);
    border-radius: var(--radius-lg);
    background: var(--surface-raised);
  }

  .acts {
    margin-top: var(--space-3);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .act {
    display: flex;
    gap: var(--space-3);
  }

  .number {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 2.9rem;
    flex-shrink: 0;
  }

  .number strong {
    font-family: var(--font-display);
    font-size: 1.35rem;
    font-weight: 600;
    line-height: 1.2;
    color: var(--display-color);
  }

  .stages {
    display: grid;
    flex: 1;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-2);
    min-width: 0;
  }

  .stage {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-width: 0;
    padding: 0.6rem 0.75rem;
    border-radius: var(--radius-md);
    background: var(--surface-quiet);
  }

  .single {
    grid-template-columns: minmax(0, 1fr);
  }

  .boss {
    flex-direction: row;
    align-items: center;
    gap: var(--space-3);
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

  .toggle {
    display: none;
  }

  @media (max-width: 640px) {
    .act {
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    .number {
      width: 2.4rem;
    }

    .toggle {
      display: flex;
      flex: 1;
      align-items: center;
      justify-content: space-between;
      min-height: 2.75rem;
      padding: 0 0.75rem;
      border-radius: var(--radius-md);
      background: var(--control-fill);
      font-size: var(--text-sm);
      font-weight: 600;
      color: var(--foreground-mid);
    }

    .chevron {
      width: 0.5rem;
      height: 0.5rem;
      border: solid currentColor;
      border-width: 0 2px 2px 0;
      transform: translateY(-2px) rotate(45deg);
    }

    .toggle[aria-expanded="true"] .chevron {
      transform: translateY(2px) rotate(225deg);
    }

    .stages:not(.single) {
      display: none;
      flex-basis: 100%;
      grid-template-columns: minmax(0, 1fr);
    }

    .stages.open:not(.single) {
      display: grid;
    }
  }

  .stage > :global(.hints) {
    margin-top: auto;
  }
</style>
