<script lang="ts">
  /**
   * "What to invest in": talents, level, constellations and signature weapon
   * as separate cards. Each card measures a different step, so each is ranked
   * and scaled on its own (see invest-cards.ts).
   */
  import InvestCard from "#lib/ui/components/character/builds-panel/InvestCard.svelte";
  import {
    otherInvestSections,
    lowPriorityTalents,
    talentTargets,
  } from "#lib/characters/invest-sections.js";
  import type { CharacterKit } from "#lib/types/character-kit.js";
  import type { CharacterIndex } from "#lib/types/investment.js";

  let {
    kit,
    builds,
  }: {
    kit: CharacterKit;
    builds: CharacterIndex;
  } = $props();

  let talents = $derived(talentTargets(kit, builds));
  let sections = $derived(otherInvestSections(kit, builds));
  let kinds = $derived(sections.map((section) => section.kind));
</script>

{#if talents.length || sections.length}
  <section class="board-section investment">
    <h2 class="section-title">What to invest in</h2>
    <div
      class="invest-grid"
      class:withTalents={talents.length > 0}
      class:withCons={kinds.includes("constellation")}
      class:stackWeapon={kinds.includes("level") && kinds.includes("signature")}
    >
      {#if talents.length}<InvestCard
          kind="talent"
          title="Talents"
          rows={talents}
          lowPriority={lowPriorityTalents(talents, builds)}
        />{/if}
      {#each sections as section (section.kind)}
        <InvestCard {...section} />
      {/each}
    </div>
  </section>
{/if}

<style>
  .investment {
    container-type: inline-size;
  }

  .invest-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
  }

  @container (min-width: 50rem) {
    .invest-grid {
      grid-template-columns: none;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 50rem);
      grid-template-rows: auto;
    }

    .withTalents {
      grid-template-columns: 15.5rem;
    }

    .withCons {
      grid-auto-columns: minmax(0, 1fr);
    }

    /* Keep the phone's reading order in the DOM. */
    .stackWeapon {
      grid-template-rows: auto auto;
    }
    .stackWeapon :global([data-kind="talent"]),
    .stackWeapon :global([data-kind="constellation"]) {
      grid-row: 1 / -1;
    }
    .stackWeapon :global([data-kind="constellation"]) {
      order: 1;
    }
  }
</style>
