<script lang="ts">
  import { untrack } from "svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import Button from "#lib/ui/components/Button.svelte";
  import Select from "#lib/ui/components/Select.svelte";
  import UsageSeriesChart from "#lib/ui/components/UsageSeriesChart.svelte";
  import UsageStats, {
    type Extreme,
  } from "./analytics-panel/UsageStats.svelte";
  import TeammateHistory from "./analytics-panel/TeammateHistory.svelte";
  import BossClears from "./analytics-panel/BossClears.svelte";
  import {
    analyticsCacheKey,
    fetchCharacterAnalytics,
    getCharacterAnalyticsCached,
    isAbortError,
    isTimeoutError,
  } from "#lib/app/character-analytics.js";
  import {
    bossClearsView,
    teamHistory,
    usageHeadline,
  } from "#lib/characters/character-analytics-view.js";
  import type {
    Character,
    CharacterAnalyticsMode,
    CharacterAnalyticsPayload,
  } from "#lib/definitions.js";

  let {
    nameId,
    characterName,
    mapping,
    ownedNameIdsSet,
  }: {
    nameId: string;
    characterName: string;
    mapping: Map<string, Character>;
    ownedNameIdsSet: Set<string>;
  } = $props();

  const ANALYTICS_MODE_OPTIONS = [
    { value: "stygian" as const, label: "Stygian" },
    { value: "abyss" as const, label: "Abyss" },
  ];

  const INITIAL_ANALYTICS_MODE: CharacterAnalyticsMode = "stygian";
  let analyticsMode = $state<CharacterAnalyticsMode>(INITIAL_ANALYTICS_MODE);
  // First-paint seed only; the $effect below tracks later nameId changes.
  const seedKey = untrack(() =>
    analyticsCacheKey(INITIAL_ANALYTICS_MODE, nameId),
  );
  const seedPayload = getCharacterAnalyticsCached(seedKey);
  let analyticsPayload = $state<CharacterAnalyticsPayload | null>(seedPayload);
  let analyticsError = $state<string | null>(null);
  let analyticsLoading = $state(false);
  let analyticsKey = $state<string | null>(seedPayload ? seedKey : null);
  let analyticsAbort: AbortController | null = null;

  $effect(() => {
    const id = nameId;
    const mode = analyticsMode;
    const key = analyticsCacheKey(mode, id);
    const fromModule = getCharacterAnalyticsCached(key);
    if (fromModule) {
      // Instant paint from last success; still refetch below.
      untrack(() => {
        analyticsPayload = fromModule;
        analyticsKey = key;
        analyticsError = null;
      });
    }

    void loadAnalytics(id, mode, key);
    return () => {
      analyticsAbort?.abort();
    };
  });

  function loadAnalytics(
    id: string,
    mode: CharacterAnalyticsMode,
    key: string,
  ) {
    analyticsAbort?.abort();
    const controller = new AbortController();
    analyticsAbort = controller;

    analyticsLoading = true;
    analyticsError = null;
    if (untrack(() => analyticsKey) !== key) {
      analyticsPayload = null;
    }

    return fetchCharacterAnalytics(id, mode, controller.signal)
      .then((payload) => {
        if (analyticsAbort !== controller) return;
        if (controller.signal.aborted) {
          analyticsLoading = false;
          return;
        }
        analyticsPayload = payload;
        analyticsKey = key;
        analyticsLoading = false;
      })
      .catch((err) => {
        if (analyticsAbort !== controller) return;
        if (controller.signal.aborted || isAbortError(err)) {
          analyticsLoading = false;
          return;
        }
        analyticsLoading = false;
        analyticsError = isTimeoutError(err)
          ? "Request timed out"
          : err instanceof Error
            ? err.message
            : "Failed to load analytics";
        // Same-key refresh failed: keep the cached view; only drop state on key change.
        if (untrack(() => analyticsKey) === key) return;
        analyticsPayload = null;
        analyticsKey = null;
      });
  }

  let headline = $derived(
    analyticsPayload ? usageHeadline(analyticsPayload.usage) : null,
  );
  let history = $derived(
    analyticsPayload
      ? teamHistory(analyticsPayload.teams, analyticsPayload.usage, nameId)
      : null,
  );
  let bosses = $derived(
    analyticsPayload?.mode === "stygian"
      ? bossClearsView(analyticsPayload.bossClears ?? [])
      : null,
  );

  // Peak / Low call out their version on the chart: hover previews, a click
  // pins it (useful on touch, where there is no hover).
  let hovered = $state<Extreme | null>(null);
  let pinned = $state<Extreme | null>(null);
  let highlight = $derived.by(() => {
    const which = hovered ?? pinned;
    if (!which || !headline) return null;
    return { index: headline[which].index, label: which };
  });

  async function retryAnalytics() {
    const key = analyticsCacheKey(analyticsMode, nameId);
    await loadAnalytics(nameId, analyticsMode, key);
  }
</script>

<div
  role="tabpanel"
  id="tabpanel-analytics"
  aria-labelledby="tab-analytics"
  tabindex="0"
>
  <section class="board-section">
    <div class="teams-head">
      <div class="teams-label">
        <span class="teams-label-text" id="analytics-mode-label">Usage:</span>
        <Select
          id="analytics-mode-trigger"
          options={ANALYTICS_MODE_OPTIONS}
          bind:value={analyticsMode}
          bare
          aria-labelledby="analytics-mode-label analytics-mode-trigger"
        />
      </div>
    </div>

    {#if analyticsError && !analyticsPayload}
      <EmptyState message="Could not load usage history right now.">
        {#snippet action()}
          <Button variant="secondary" onclick={retryAnalytics}>Try again</Button
          >
        {/snippet}
      </EmptyState>
    {:else if analyticsPayload && analyticsKey === analyticsCacheKey(analyticsMode, nameId)}
      <div class="analytics-payload" class:is-refreshing={analyticsLoading}>
        {#if analyticsLoading}
          <p class="analytics-refresh meta-sub" aria-live="polite">
            Refreshing…
          </p>
        {:else if analyticsError}
          <p class="analytics-refresh meta-sub" role="status">
            {analyticsError}
          </p>
        {/if}
        {#if analyticsPayload.usage.length === 0 || !headline}
          <EmptyState message="No usage history for {characterName} yet." />
        {:else}
          <UsageStats {headline} bind:hovered bind:pinned />

          <div class="analytics-chart">
            <UsageSeriesChart
              points={analyticsPayload.usage}
              detailed
              {highlight}
            />
          </div>
        {/if}

        {#if history && history.rows.length > 0}
          <TeammateHistory {history} {mapping} {ownedNameIdsSet} {characterName} />
        {/if}

        {#if bosses && bosses.allTime.length > 0}
          <BossClears {bosses} {characterName} />
        {/if}
      </div>
    {:else}
      <LoadingState variant="pulse" message="Loading usage history…" />
    {/if}
  </section>
</div>

<style>
  .teams-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin-bottom: var(--space-3);
  }

  .teams-label {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
  }

  .teams-label-text {
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 600;
    letter-spacing: var(--tracking-title);
    text-transform: uppercase;
    color: var(--foreground-color);
  }

  .analytics-payload {
    position: relative;
  }

  .analytics-payload.is-refreshing {
    opacity: 0.72;
  }

  .analytics-refresh {
    margin: 0 0 var(--space-2);
  }

  .analytics-chart {
    margin-top: var(--space-2);
  }

</style>
