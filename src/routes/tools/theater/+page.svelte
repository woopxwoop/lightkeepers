<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { loadTheaterSeasons } from "#lib/app/theater.js";
  import { authClient } from "#lib/auth-client.js";
  import { addressUrl } from "#lib/query-state.js";
  import { needsRosterSetup } from "#lib/roster/roster-setup.js";
  import { theaterReadiness } from "#lib/roster/theater-readiness.js";
  import {
    DIFFICULTY_NAMES,
    defaultDifficulty,
    difficultyName,
    entrySteps,
    seasonPicks,
  } from "#lib/roster/theater-view.js";
  import {
    charactersHydrated,
    charactersOwned,
    hasSavedRoster,
  } from "#lib/stores/roster.js";
  import type { TheaterSeason } from "#lib/types/theater.js";
  import { rosterPath } from "#lib/ui/nav-links.js";
  import { replaceQuery } from "#lib/ui/url-pick.js";
  import Button from "#lib/ui/components/Button.svelte";
  import PullsCta from "#lib/ui/components/stygian-solution-board/PullsCta.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import ActList from "./theater-view/ActList.svelte";
  import ArcanaPanel from "./theater-view/ArcanaPanel.svelte";
  import BossList from "./theater-view/BossList.svelte";
  import CastPanel from "./theater-view/CastPanel.svelte";
  import ElementEmblem from "./theater-view/ElementEmblem.svelte";
  import PickTabs from "./theater-view/PickTabs.svelte";

  let seasons = $state.raw<TheaterSeason[] | null>(null);
  let now = $state.raw(new Date());
  let picks = $derived(seasons && seasonPicks(seasons, now));
  let failed = $state(false);

  async function load() {
    failed = false;
    try {
      seasons = await loadTheaterSeasons();
    } catch (error) {
      console.error("[theater] load failed:", error);
      // A failed refresh keeps what's already on screen.
      failed = !seasons;
    }
  }

  // A page left open over a reset moves on to the new season.
  onMount(() => {
    void load();
    const timer = setInterval(() => (now = new Date()), 60_000);
    return () => clearInterval(timer);
  });

  function refresh() {
    if (document.hidden) return;
    now = new Date();
    void load();
  }

  const session = authClient.useSession();
  /** Same gate as Abyss and Stygian: the default roster isn't the player's. */
  let rosterSetup = $derived(
    needsRosterSetup({
      sessionPending: $session.isPending,
      hasSavedRoster: $hasSavedRoster,
      sessionData: $session.data,
    }),
  );
  let roster = $derived(rosterSetup ? [] : $charactersOwned);

  let url = $derived(addressUrl(page));
  let pick = $derived(
    picks?.find((p) => p.when === url.searchParams.get("season")) ?? picks?.[0],
  );
  let readiness = $derived(pick && theaterReadiness(pick.season, roster));
  let tier = $derived.by(() => {
    if (!readiness) return 1;
    const asked =
      DIFFICULTY_NAMES.findIndex(
        (name) => name.toLowerCase() === url.searchParams.get("mode"),
      ) + 1;
    return readiness.difficulties.some((d) => d.difficulty === asked)
      ? asked
      : defaultDifficulty(readiness);
  });
  let ready = $derived(
    readiness?.difficulties.find((d) => d.difficulty === tier),
  );
  let stages = $derived(
    pick?.season.difficulties.find((d) => d.difficulty === tier),
  );

  /** The game counts its trial characters in the cast, so the page does too. */
  let trials = $derived(pick?.season.openers.length ?? 0);
  let modeOptions = $derived(
    (readiness?.difficulties ?? []).map((d) => ({
      value: difficultyName(d.difficulty).toLowerCase(),
      label: difficultyName(d.difficulty),
      note: rosterSetup
        ? `${trials + d.required}`
        : d.missing === 0
          ? "✓"
          : d.friendFills
            ? "+ friend"
            : `${trials + d.ready.length}/${trials + d.required}`,
    })),
  );
</script>

<svelte:document onvisibilitychange={refresh} />

<PageShell class="gap-4">
  <header class="page-head">
    <SectionTabs section="endgame" />
    <div class="page-head-text">
      <h1 class="page-title">Imaginarium Theater</h1>
      {#if pick}
        <p class="page-meta">
          <span>{pick.countdown}</span>
          <span class="page-meta-sep" aria-hidden="true">·</span>
          {#each pick.season.elements as element (element)}
            <ElementEmblem {element} />
          {/each}
        </p>
      {/if}
    </div>
  </header>

  {#if failed}
    <EmptyState message="Could not load Theater right now.">
      {#snippet action()}
        <Button variant="secondary" onclick={load}>Try again</Button>
      {/snippet}
    </EmptyState>
  {:else if !picks || !$charactersHydrated}
    <LoadingState message="Loading Theater…" />
  {:else if !pick || !ready || !stages}
    <EmptyState message="No Theater season to show yet." />
  {:else}
    <div class="pickers">
      <div class="seasons">
        <PickTabs
          label="Season"
          options={picks.map((p) => ({
            value: p.when,
            label: p.month,
            note: p.when === "now" ? "Now" : "Next",
          }))}
          value={pick.when}
          onpick={(when) =>
            replaceQuery({ season: when === picks?.[0]?.when ? null : when })}
        />
      </div>
      <div class="modes">
        <PickTabs
          label="Difficulty"
          options={modeOptions}
          value={difficultyName(tier).toLowerCase()}
          onpick={(mode) => replaceQuery({ mode })}
        />
      </div>
    </div>

    {#if rosterSetup}
      <EmptyState message="Add your roster to see if you can enter.">
        {#snippet action()}
          <PullsCta href={rosterPath}>Configure roster</PullsCta>
        {/snippet}
      </EmptyState>
    {:else}
      <CastPanel
        season={pick.season}
        difficulty={ready}
        steps={entrySteps(readiness!, tier)}
        onpick={(difficulty) =>
          replaceQuery({ mode: difficultyName(difficulty).toLowerCase() })}
      />
    {/if}

    <BossList acts={stages.acts} />
    <!-- Keyed: what was opened belongs to the season and difficulty shown. -->
    {#key `${pick.season.seasonId}:${tier}`}
      <ActList acts={stages.acts} />
    {/key}
    {#if stages.arcana.length > 0}
      <ArcanaPanel arcana={stages.arcana} />
    {/if}
  {/if}
</PageShell>

<style>
  .page-head {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .page-meta {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .pickers {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .seasons {
    flex: 0 1 15rem;
  }

  .modes {
    flex: 0 1 38rem;
  }

  @media (max-width: 640px) {
    .seasons,
    .modes {
      flex-basis: 100%;
    }
  }
</style>
