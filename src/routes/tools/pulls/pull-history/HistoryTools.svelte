<script lang="ts">
  /** Beside the page title: which game account, and the import. */
  import { accountOptions } from "#lib/pulls/pull-view.js";
  import Button from "#lib/ui/components/Button.svelte";
  import Select from "#lib/ui/components/Select.svelte";
  import IconUpload from "#lib/ui/icons/IconUpload.svelte";
  import type { PullHistoryState } from "./pull-history-state.svelte.js";

  let { history }: { history: PullHistoryState } = $props();
</script>

<div class="tools">
  {#if history.uids.length > 1}
    <Select
      class="account-select"
      aria-label="Game account"
      fit="value"
      options={accountOptions(history.uids)}
      bind:value={() => history.current?.uid ?? "", history.pick}
    />
  {/if}
  <Button class="import" onclick={() => (history.importing = true)}>
    <IconUpload size={16} />
    Import
  </Button>
</div>

<style>
  .tools {
    display: flex;
    gap: 0.6rem;
  }

  .tools :global(.import),
  .tools :global(.account-select .select-trigger) {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 2.3rem;
    padding-inline: 0.85rem;
    color: var(--foreground-color);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .tools :global(.account-select .select-trigger) {
    background: var(--surface-quiet);
  }

  /* Import stays by the title, and the account goes beside the switch. */
  @media (max-width: 640px) {
    .tools {
      display: contents;
    }

    .tools :global(.account-select) {
      order: 2;
    }

    .tools :global(.account-select .select-trigger) {
      min-height: 2.75rem;
    }
  }
</style>
