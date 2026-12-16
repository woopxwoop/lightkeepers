<script lang="ts">
  /** Sync state of one synced document, with a retry when it can't be read. */
  import type { SyncedDoc } from "#lib/sync/synced-doc.js";
  import { syncStatusLabel } from "#lib/app/sync-status-label.js";
  import Button from "#lib/ui/components/Button.svelte";
  import SettingsRow from "./SettingsRow.svelte";

  let {
    label,
    sync,
    onchoose,
  }: {
    label: string;
    sync: Pick<SyncedDoc<unknown>, "view" | "refresh">;
    /** Reopens the "which copy do you want" question. */
    onchoose?: () => void;
  } = $props();

  const view = $derived(sync.view);
  const status = $derived(syncStatusLabel($view));
</script>

<SettingsRow {label} hint={status.detail}>
  <span class="sync-state" role="status">
    {#if status.done}<span aria-hidden="true">✓</span>{/if}
    {status.text}
  </span>
  {#if $view.status === "offline"}
    <Button onclick={() => void sync.refresh()}>Retry</Button>
  {:else if $view.status === "ask" && onchoose}
    <Button onclick={onchoose}>Choose</Button>
  {/if}
</SettingsRow>

<style>
  .sync-state {
    font-size: var(--text-sm);
    color: var(--foreground-color);
    white-space: nowrap;
  }
</style>
