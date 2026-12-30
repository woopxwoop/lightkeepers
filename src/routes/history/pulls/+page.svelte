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

<PageShell class="gap-5">
  <SectionTabs section="account" />
  <h1 class="sr-only">Pull history</h1>
  {#if history.current}
    <div class="tools">
      <HistoryTools {history} />
    </div>
  {/if}

  <HistoryView {history} signingIn={$session.isPending} />
</PageShell>

<style>
  .tools {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.6rem;
  }
</style>
