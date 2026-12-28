<script lang="ts">
  /** Remove one game account's pulls, such as those saved under a wrong UID. */
  import { PullsError, removePullHistory } from "#lib/app/pulls.js";
  import type { PullHistory } from "#lib/pulls/pull-history.js";
  import { isUid, uidServer } from "#lib/pulls/uid.js";
  import Button from "#lib/ui/components/Button.svelte";
  import ModalSheet from "#lib/ui/components/ModalSheet.svelte";

  let {
    account,
    history,
    onremoved,
    onfailed,
  }: {
    account: string;
    history: PullHistory;
    /** Told which server the pulls were from. */
    onremoved: (server: string) => void;
    /** They may be gone: only the answer could have been lost. */
    onfailed: () => void;
  } = $props();

  let open = $state(false);
  let busy = $state(false);
  let error = $state("");

  let server = $derived(
    isUid(history.uid) ? uidServer(history.uid).name : "Unknown",
  );

  async function remove() {
    if (busy) return;
    busy = true;
    error = "";
    try {
      const name = server;
      await removePullHistory(account, history.uid);
      open = false;
      onremoved(name);
    } catch (err) {
      error =
        err instanceof PullsError
          ? err.message
          : "Could not remove your pulls. Try again.";
      onfailed();
    } finally {
      busy = false;
    }
  }
</script>

<button
  type="button"
  class="start text-link"
  onclick={() => {
    error = "";
    open = true;
  }}>Remove these pulls</button
>

<ModalSheet
  {open}
  onclose={() => (open = false)}
  labelledby="remove-pulls-title"
  initialFocus=".keep"
  closeDisabled={busy}
>
  {#snippet head()}
    <h2 id="remove-pulls-title" class="title">Remove these pulls?</h2>
  {/snippet}
  <div>
    <p class="uid">{server} {history.uid}</p>
    <p>
      {history.pulls.length.toLocaleString("en-US")} pulls. This can't be undone.
    </p>
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="actions">
    <Button class="keep" disabled={busy} onclick={() => (open = false)}>
      Keep
    </Button>
    <button type="button" class="remove" disabled={busy} onclick={remove}>
      {busy ? "Removing…" : "Remove"}
    </button>
  </div>
</ModalSheet>

<style>
  .start {
    align-self: flex-start;
    min-height: 2.75rem;
    border: 0;
    background: none;
    color: var(--foreground-mid);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .start:hover {
    color: var(--foreground-color);
  }

  .title {
    font-family: var(--font-display);
    font-size: 1.125rem;
    font-weight: 600;
  }

  .uid {
    font-family: var(--font-display);
    font-size: 1.125rem;
    font-weight: 600;
  }

  .error {
    font-weight: 600;
  }

  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.6rem;
  }

  .actions :global(.keep),
  .remove {
    min-height: 2.75rem;
    font-size: var(--text-md);
  }

  /* The same as "Delete account" in Settings. */
  .remove {
    border: var(--border-width) solid #b4604f;
    border-radius: var(--radius-md);
    background: none;
    color: #f2b3a5;
    cursor: pointer;
    transition: var(--control-transition);
  }

  .remove:hover:not(:disabled) {
    border-color: #d97a66;
    background: #2a1210;
  }

  .remove:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
</style>
