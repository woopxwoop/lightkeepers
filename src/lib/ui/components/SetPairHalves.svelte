<script lang="ts">
  /**
   * A 2pc + 2pc recommendation: each bonus it wants, with the sets that give
   * it. Two halves with the same bonus show once, as "2 ×".
   */
  import { useEquipmentData } from "#lib/equipment/equipment-data.svelte.js";
  import {
    artifactSetByKey,
    artifactSetIconSrc,
    artifactSetName,
  } from "#lib/equipment/equipment-data.js";
  import {
    isSameHalf,
    type SetHalves,
  } from "#lib/characters/character-builds.js";
  import GameText from "#lib/ui/components/GameText.svelte";

  let { halves }: { halves: SetHalves } = $props();

  const equipment = useEquipmentData();

  let twice = $derived(isSameHalf(halves));
  let rows = $derived.by(() => {
    void equipment.version;
    return (twice ? halves.slice(0, 1) : halves).map((keys) => ({
      bonus:
        artifactSetByKey
          .get(keys[0])
          ?.bonuses.find((bonus) => bonus.needCount === 2)?.description ?? "",
      sets: keys.map((key) => ({
        key,
        name: artifactSetName(key) ?? key,
        icon: artifactSetIconSrc(key),
      })),
    }));
  });
</script>

<span class="halves">
  {#each rows as row, i (i)}
    <span class="half">
      <span class="bonus">
        {twice ? "2 × " : ""}2pc
        <GameText text={row.bonus} />
      </span>
      <span class="half-sets">
        {#each row.sets as set (set.key)}
          {#if set.icon}
            <img
              src={set.icon}
              alt={set.name}
              title={set.name}
              loading="lazy"
            />
          {:else}
            <span>{set.name}</span>
          {/if}
        {/each}
      </span>
    </span>
  {/each}
</span>

<style>
  .halves {
    display: grid;
    gap: 0.5rem;
  }

  .half {
    display: grid;
    gap: 0.2rem;
  }

  .bonus {
    font-weight: 600;
  }

  .half-sets {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .half-sets img {
    width: 1.75rem;
    height: 1.75rem;
    object-fit: contain;
  }
</style>
