<script lang="ts">
  /**
   * A 2pc + 2pc recommendation: each bonus it wants, with the sets that give
   * it. Two equal halves show once: "2 ×" one bonus, or any two of several.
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
  const bonusOf = (key: string) =>
    artifactSetByKey.get(key)?.bonuses.find((bonus) => bonus.needCount === 2)
      ?.description ?? "";

  let rows = $derived.by(() => {
    void equipment.version;
    return (twice ? halves.slice(0, 1) : halves).flatMap((keys) =>
      [...new Set(keys.map(bonusOf))].map((bonus, i) => ({
        bonus,
        or: i > 0 && !twice,
        sets: keys
          .filter((key) => bonusOf(key) === bonus)
          .map((key) => ({
            key,
            name: artifactSetName(key) ?? key,
            icon: artifactSetIconSrc(key),
          })),
      })),
    );
  });
  let anyTwo = $derived(twice && rows.length > 1);
</script>

<span class="halves">
  {#if anyTwo}<span class="bonus">Any two of these sets</span>{/if}
  {#each rows as row, i (i)}
    <span class="half">
      <span class="bonus">
        {twice && !anyTwo ? "2 × " : row.or ? "or " : ""}2pc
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
