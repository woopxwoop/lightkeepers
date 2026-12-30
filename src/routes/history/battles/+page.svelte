<script lang="ts">
  /** Each endgame mode's newest season, one result each. */
  import { modeCards } from "#lib/boards/battle-history.js";
  import LinkTabs from "#lib/ui/components/LinkTabs.svelte";
  import { appPath, historyLinks } from "#lib/ui/nav-links.js";
  import BattlesReady from "./battles-view/BattlesReady.svelte";
  import ModeCard from "./battles-view/ModeCard.svelte";
  import ServerSelect from "./battles-view/ServerSelect.svelte";
</script>

<h1 class="sr-only">Battle history</h1>
<div class="head">
  <LinkTabs links={historyLinks} label="Kind of history" />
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
        <p>See how you did each season.</p>
        <a class="control control-primary" href={appPath}>Get the desktop app</a
        >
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
  }
</style>
