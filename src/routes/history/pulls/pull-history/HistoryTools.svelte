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
  <Button onclick={() => (history.importing = true)}>
    <IconUpload size={16} />
    Import
  </Button>
</div>

<style>
  .tools {
    display: flex;
    gap: 0.6rem;
  }
</style>
