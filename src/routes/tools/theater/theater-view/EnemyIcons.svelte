<script lang="ts">
  import { enemyIcons } from "#lib/roster/theater-view.js";
  import type { TheaterEnemy } from "#lib/types/theater.js";
  import { getEnemyAsset } from "#lib/utils.js";

  let { enemies, large = false }: { enemies: TheaterEnemy[]; large?: boolean } =
    $props();

  let icons = $derived(enemyIcons(enemies));
  let missing = $state<Record<string, boolean>>({});
</script>

<ul class="enemies" class:large>
  {#each icons as { icon, name } (icon)}
    <li title={name}>
      {#if missing[icon]}
        <span class="none" role="img" aria-label={name}>?</span>
      {:else}
        <img
          src={getEnemyAsset(icon)}
          alt={name}
          loading="lazy"
          onerror={() => (missing[icon] = true)}
        />
      {/if}
    </li>
  {/each}
</ul>

<style>
  .enemies {
    --enemy-size: 2.5rem;
    display: flex;
    gap: 0.3rem;
  }

  .large {
    --enemy-size: 3.5rem;
  }

  li {
    /* One row: a crowded stage gets smaller icons. */
    flex: 0 1 var(--enemy-size);
    min-width: 0;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--control-fill);
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .none {
    display: grid;
    place-items: center;
    height: 100%;
    color: var(--foreground-mid);
  }

  /* Narrow stage cards would shrink them too far. */
  @media (max-width: 1000px) {
    .enemies {
      flex-wrap: wrap;
    }

    li {
      flex-shrink: 0;
    }
  }
</style>
