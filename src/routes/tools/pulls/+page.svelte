<script lang="ts">
  /** Pulls: who to pull next, or the player's own history (`?view=history`). */
  import { page } from "$app/state";
  import { authClient } from "#lib/auth-client.js";
  import { addressUrl, readEnum } from "#lib/query-state.js";
  import { charactersOwned } from "#lib/stores/roster.js";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import SegmentedControl from "#lib/ui/components/SegmentedControl.svelte";
  import { replaceQuery } from "#lib/ui/url-pick.js";
  import { ownedNameIds } from "#lib/utils.js";
  import HistoryTools from "./pull-history/HistoryTools.svelte";
  import HistoryView from "./pull-history/HistoryView.svelte";
  import { usePullHistory } from "./pull-history/pull-history-state.svelte.js";
  import SuggestionsView from "./SuggestionsView.svelte";

  const VIEWS = ["suggestions", "history"] as const;
  const VIEW_OPTIONS = [
    { value: "suggestions", label: "Suggestions" },
    { value: "history", label: "History" },
  ] as const;

  let { data } = $props();

  let view = $derived(readEnum(addressUrl(page), "view", VIEWS, "suggestions"));
  let ownedCount = $derived(ownedNameIds($charactersOwned).size);

  const session = authClient.useSession();
  const history = usePullHistory({
    account: () => $session.data?.user?.id ?? null,
    active: () => view === "history",
    characters: () => data.characters,
  });
</script>

<PageShell class="pulls-page gap-8">
  <header class="page-head">
    <div class="page-head-text">
      <SectionTabs section="planner" />
      <h1 class="page-title">
        {view === "history" ? "Pull history" : "Pull Suggestions"}
      </h1>
      {#if view === "suggestions" && ownedCount > 0}
        <p class="page-meta">
          Based on your {ownedCount} character{ownedCount === 1 ? "" : "s"} and Stygian
          usage
        </p>
      {/if}
    </div>
    <SegmentedControl
      class="view-switch"
      aria-label="Show"
      options={VIEW_OPTIONS}
      bind:value={
        () => view,
        (next) => replaceQuery({ view: next === "suggestions" ? null : next })
      }
    />
    {#if view === "history" && history.current}
      <HistoryTools {history} />
    {/if}
  </header>

  {#if view === "history"}
    <HistoryView {history} signingIn={$session.isPending} />
  {:else}
    <SuggestionsView mapping={data.mapping} />
  {/if}
</PageShell>

<style>
  .page-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.6rem;
    padding-bottom: 0.875rem;
    border-bottom: var(--border-width) solid rgba(255, 255, 255, 0.14);
  }

  .page-head-text {
    flex: 1 1 auto;
  }

  /* The title and its buttons share a row, and the switch gets its own. */
  @media (max-width: 640px) {
    .page-head :global(.view-switch) {
      order: 1;
      flex: 1 1 14rem;
    }

    .page-head :global(.view-switch .segment) {
      flex: 1;
      min-height: 2.4rem;
    }
  }
</style>
