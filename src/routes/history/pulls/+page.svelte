<script lang="ts">
  /** The player's own pulls: pity and past 5-stars per banner. */
  import { authClient } from "#lib/auth-client.js";
  import LinkTabs from "#lib/ui/components/LinkTabs.svelte";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import { historyLinks } from "#lib/ui/nav-links.js";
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

<PageShell class="gap-5">
  <SectionTabs section="account" />
  <h1 class="sr-only">Pull history</h1>
  <div class="head">
    <LinkTabs links={historyLinks} label="Kind of history" />
    {#if history.current}
      <HistoryTools {history} />
    {/if}
  </div>

  <HistoryView {history} signingIn={$session.isPending} />
</PageShell>

<style>
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }
</style>
