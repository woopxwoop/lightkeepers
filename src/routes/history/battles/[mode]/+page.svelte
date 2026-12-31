<script lang="ts">
  /** Every season saved in one mode, with its fights and teams. */
  import {
    MODE_NAMES,
    modeCards,
    seasonSummaries,
  } from "#lib/boards/battle-history.js";
  import BackLink from "#lib/ui/components/BackLink.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import GetTheApp from "#lib/ui/components/GetTheApp.svelte";
  import LinkTabs from "#lib/ui/components/LinkTabs.svelte";
  import { battlesPath } from "#lib/ui/nav-links.js";
  import AbyssSeason from "../battles-view/AbyssSeason.svelte";
  import BattlesReady from "../battles-view/BattlesReady.svelte";
  import { battlesState } from "../battles-view/battles-state.svelte.js";
  import { modeLinks } from "../battles-view/mode-links.js";
  import ModeArt from "../battles-view/ModeArt.svelte";
  import ServerSelect from "../battles-view/ServerSelect.svelte";
  import StygianSeason from "../battles-view/StygianSeason.svelte";
  import TheaterSeason from "../battles-view/TheaterSeason.svelte";

  let { data } = $props();

  const battles = battlesState();
  const ROWS = {
    stygian: StygianSeason,
    abyss: AbyssSeason,
    theater: TheaterSeason,
  };

  let mode = $derived(data.mode);
  let Row = $derived(ROWS[mode]);
  /** The same picture as the mode's card on the overview. */
  let art = $derived.by(() => {
    const saved = battles.saved;
    if (!saved) return null;
    return modeCards(saved.account, saved, saved.at).find(
      (card) => card.mode === mode,
    )!.art;
  });
</script>

<header>
  {#if art}
    <span class="art"
      >{#key mode}<ModeArt {art} clear />{/key}</span
    >
  {/if}
  <div class="title">
    <BackLink href="{battlesPath}{battles.query}">‹ Battles</BackLink>
    <h1 class="page-title">{MODE_NAMES[mode]} history</h1>
  </div>
  <div class="tools">
    <ServerSelect />
    <LinkTabs links={modeLinks} label="Mode" query={battles.query} />
  </div>
</header>

<BattlesReady>
  {#snippet children(saved)}
    {@const seasons = seasonSummaries(mode, saved.account, saved)}
    {#if seasons.length}
      <div class="seasons">
        <!-- By server too: an open row must not stay open on another account. -->
        {#each seasons as season (`${saved.server}:${mode}:${season.scheduleId}`)}
          <Row {season} {saved} />
        {/each}
      </div>
    {:else}
      <EmptyState>
        <p>No {MODE_NAMES[mode]} seasons saved yet.</p>
        <p>The Lightkeepers Desktop App saves your wins as you play.</p>
        {#snippet action()}
          <GetTheApp />
        {/snippet}
      </EmptyState>
    {/if}
  {/snippet}
</BattlesReady>

<style>
  header {
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    min-height: 9.5rem;
  }

  .art {
    position: absolute;
    /* Up behind the section tabs. */
    inset: -3.5rem auto -1.25rem 50%;
    width: min(38rem, 60%);
    transform: translateX(-50%);
    pointer-events: none;
    mask-image: radial-gradient(
      ellipse 50% 50% at center,
      black 55%,
      transparent
    );
  }

  .title,
  .tools {
    position: relative;
  }

  .title {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.6rem;
  }

  .seasons {
    container-type: inline-size;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: var(--background-mid);
  }

  @media (max-width: 767px) {
    header {
      flex-direction: column;
      align-items: stretch;
      justify-content: flex-end;
      gap: 0.8rem;
      min-height: 11rem;
    }

    .art {
      inset: -1rem auto 3rem 50%;
      width: 100vw;
      mask-image: linear-gradient(transparent, black 30% 45%, transparent);
    }

    .tools {
      flex-direction: column;
      align-items: stretch;
    }
  }
</style>
