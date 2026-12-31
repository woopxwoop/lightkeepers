<script lang="ts">
  /** Each endgame mode's newest season, one result each. */
  import { modeCards } from "#lib/boards/battle-history.js";
  import GetTheApp from "#lib/ui/components/GetTheApp.svelte";
  import LinkTabs from "#lib/ui/components/LinkTabs.svelte";
  import { historyLinks } from "#lib/ui/nav-links.js";
  import BattlesReady from "./battles-view/BattlesReady.svelte";
  import ModeCard from "./battles-view/ModeCard.svelte";
  import ServerSelect from "./battles-view/ServerSelect.svelte";
</script>

<h1 class="sr-only">Battle history</h1>
<div class="head">
  {#if historyLinks.length > 1}
    <LinkTabs links={historyLinks} label="Kind of history" />
  {/if}
  <ServerSelect />
</div>

<BattlesReady>
  {#snippet children(saved)}
    {@const cards = modeCards(saved.account, saved, saved.at)}
    {@const blank = cards.every((card) => !card.season)}
    <div class="cards">
      {#each cards as card (card.mode)}
        <ModeCard {card} {blank} />
      {/each}
    </div>
    {#if blank}
      <div class="start">
        <p>The Lightkeepers Desktop App saves your wins as you play.</p>
        <GetTheApp />
      </div>
    {/if}
  {/snippet}
</BattlesReady>

<style>
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }

  /* One server and no other history: nothing to pick. */
  .head:not(:has(:global(*))) {
    display: none;
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1rem;
  }

  @media (max-width: 899px) {
    .cards {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.75rem;
    }
  }

  .start {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.1rem;
    padding-block: 0.75rem;
    font-size: var(--text-lg);
    font-weight: 500;
    text-align: center;
  }
</style>
