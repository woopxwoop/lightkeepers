<script lang="ts">
  /**
   * "What to invest in": talents, level, constellations and signature weapon
   * as separate cards. Each card measures a different step, so each is ranked
   * and scaled on its own (see invest-cards.ts).
   */
  import InvestCard from "#lib/ui/components/character/builds-panel/InvestCard.svelte";
  import {
    otherInvestSections,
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
</script>

{#if talents.length || sections.length}
  <section class="board-section">
    <h2 class="section-title">What to invest in</h2>
    <div class="invest-grid">
      {#if talents.length}<InvestCard
          kind="talent"
          title="Talents"
          rows={talents}
        />{/if}
      {#each sections as section (section.kind)}
        <InvestCard {...section} />
      {/each}
    </div>
  </section>
{/if}

<style>
  .invest-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(17rem, 100%), 1fr));
    gap: var(--space-3);
    align-items: start;
  }
</style>
