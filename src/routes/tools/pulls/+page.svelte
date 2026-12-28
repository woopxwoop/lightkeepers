<script lang="ts">
  /** Pulls: who to pull next. */
  import { charactersOwned } from "#lib/stores/roster.js";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import { ownedNameIds } from "#lib/utils.js";
  import SuggestionsView from "./SuggestionsView.svelte";

  let { data } = $props();

  let ownedCount = $derived(ownedNameIds($charactersOwned).size);
</script>

<PageShell class="pulls-page gap-8">
  <header class="page-head page-head-text">
    <SectionTabs section="planner" />
    <h1 class="page-title">Pull Suggestions</h1>
    {#if ownedCount > 0}
      <p class="page-meta">
        Based on your {ownedCount} character{ownedCount === 1 ? "" : "s"} and Stygian
        usage
      </p>
    {/if}
  </header>

  <SuggestionsView mapping={data.mapping} />
</PageShell>

<style>
  .page-head {
    padding-bottom: 0.875rem;
    border-bottom: var(--border-width) solid rgba(255, 255, 255, 0.14);
  }
</style>
