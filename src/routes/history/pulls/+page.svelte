<script lang="ts">
  /** The player's own pulls: pity and past 5-stars per banner. */
  import { authClient } from "#lib/auth-client.js";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import HistoryTools from "./pull-history/HistoryTools.svelte";
  import HistoryView from "./pull-history/HistoryView.svelte";
  import { usePullHistory } from "./pull-history/pull-history-state.svelte.js";

  let { data } = $props();

  const session = authClient.useSession();
  const history = usePullHistory({
    account: () => $session.data?.user?.id ?? null,
    characters: () => data.characters,
  });
</script>

<PageShell class="gap-8">
  <header class="page-head page-head-text">
    <SectionTabs section="account" />
    <div class="title-row">
      <h1 class="page-title">Pull history</h1>
      {#if history.current}
        <HistoryTools {history} />
      {/if}
    </div>
  </header>

  <HistoryView {history} signingIn={$session.isPending} />
</PageShell>

<style>
  .page-head {
    padding-bottom: 0.875rem;
    border-bottom: var(--border-width) solid rgba(255, 255, 255, 0.14);
  }

  /* As tall as the buttons, which come once the pulls are loaded. */
  .title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    min-height: 2.3rem;
  }
</style>
