<script lang="ts">
  /** Import wish history files. Read here in the browser, then saved. */
  import { PullsError, savePullBatches } from "#lib/app/pulls.js";
  import {
    loadPullItems,
    pullItemLookup,
    type PullCharacter,
  } from "#lib/pulls/pull-items.js";
  import type { Pull, PullBatch } from "#lib/pulls/pull.js";
  import { readWishFile } from "#lib/pulls/wish-file.js";
  import Button from "#lib/ui/components/Button.svelte";
  import ModalSheet from "#lib/ui/components/ModalSheet.svelte";
  import IconCloudUp from "#lib/ui/icons/IconCloudUp.svelte";
  import UidStep from "./UidStep.svelte";

  let {
    open,
    account,
    characters,
    uids,
    current,
    onclose,
    onsaved,
    onfailed,
  }: {
    open: boolean;
    /** The signed-in user the pulls are for. */
    account: string;
    characters: readonly PullCharacter[];
    /** Game accounts with saved pulls. */
    uids: readonly string[];
    /** The game account on screen. */
    current: string | null;
    onclose: () => void;
    /** `uid` is the file's first game account. */
    onsaved: (uid: string, added: number) => void;
    /** Part of a file may be saved by then. */
    onfailed: () => void;
  } = $props();

  let input: HTMLInputElement | null = $state(null);
  let busy = $state(false);
  let error = $state("");
  let over = $state(false);
  /** A file that still needs a UID. */
  let unnamed = $state.raw<Pull[] | null>(null);
  let mismatch = $state(false);

  $effect(() => {
    if (!open) return;
    error = "";
    over = false;
    unnamed = null;
    mismatch = false;
  });

  async function importFile(file: File | undefined) {
    if (!file || busy) return;
    busy = true;
    error = "";
    const target = account;
    try {
      const lookup = await pullItemLookup(await loadPullItems(characters));
      const read = await readWishFile(file, lookup);
      // The page has moved on to another sign-in.
      if (target !== account) return;
      unnamed = null;
      mismatch = false;
      if (!read.ok) error = read.message;
      else if ("pulls" in read) unnamed = read.pulls;
      else await save(target, read.accounts);
    } catch (err) {
      if (!(err instanceof PullsError)) console.error("Import failed:", err);
      error =
        err instanceof PullsError ? err.message : "Could not read this file.";
      onfailed();
    } finally {
      busy = false;
    }
  }

  async function save(target: string, accounts: PullBatch[]) {
    const added = await savePullBatches(target, accounts);
    if (target === account) onsaved(accounts[0].uid, added);
  }

  async function importFor(uid: string) {
    if (!unnamed || busy) return;
    busy = true;
    error = "";
    try {
      await save(account, [{ uid, pulls: unnamed }]);
    } catch (err) {
      mismatch = err instanceof PullsError && err.conflict;
      if (!mismatch) {
        error =
          err instanceof PullsError
            ? err.message
            : "Could not save your pulls. Try again.";
      }
      onfailed();
    } finally {
      busy = false;
    }
  }

  function pick(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    void importFile(file);
  }

  /** Anywhere on the page, or a near miss would open the file instead. */
  function drop(event: DragEvent) {
    if (!open) return;
    event.preventDefault();
    over = false;
    void importFile(event.dataTransfer?.files[0]);
  }
</script>

<svelte:window
  ondragover={(event) => {
    if (!open) return;
    event.preventDefault();
    over = true;
  }}
  ondragleave={(event) => {
    if (!event.relatedTarget) over = false;
  }}
  ondrop={drop}
/>

<ModalSheet
  {open}
  {onclose}
  labelledby="import-pulls-title"
  initialFocus=".choose"
  closeDisabled={busy}
>
  {#snippet head()}
    <h2 id="import-pulls-title" class="title">Import pulls</h2>
  {/snippet}

  {#if unnamed}
    <!-- A new file starts over. -->
    {#key unnamed}
      <UidStep
        pulls={unnamed}
        {uids}
        {current}
        {busy}
        {mismatch}
        onimport={importFor}
        onpick={() => ((mismatch = false), (error = ""))}
        onback={() => (unnamed = null)}
      >
        {@render saves()}
      </UidStep>
    {/key}
  {:else}
    <div class="drop" class:over>
      <IconCloudUp size={26} />
      <div class="text">
        <p class="lead">Drop your wish file here</p>
        <p>UIGF or paimon.moe Excel</p>
      </div>
      <input
        bind:this={input}
        type="file"
        accept=".json,.xlsx,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        hidden
        onchange={pick}
      />
      <Button
        variant="primary"
        class="choose"
        disabled={busy}
        onclick={() => input?.click()}
      >
        {busy ? "Importing…" : "Choose file"}
      </Button>
    </div>
  {/if}

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
  {#if !unnamed}{@render saves()}{/if}
</ModalSheet>

{#snippet saves()}
  <p class="saved">Importing saves your UID and pulls to your account.</p>
{/snippet}

<style>
  .title {
    font-family: var(--font-display);
    font-size: 1.125rem;
    font-weight: 600;
  }

  .drop {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 1.25rem;
    border: 1px dashed
      color-mix(in srgb, var(--foreground-color) 40%, transparent);
    border-radius: var(--radius-lg);
    transition: var(--control-transition);
  }

  .drop > :global(svg) {
    flex-shrink: 0;
  }

  .drop.over {
    border-color: var(--foreground-color);
    background: var(--control-fill);
  }

  .text {
    flex: 1;
    min-width: 0;
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .lead {
    font-size: var(--text-base);
    font-weight: 600;
    color: var(--foreground-color);
  }

  .drop :global(.choose) {
    flex-shrink: 0;
    min-height: 2.75rem;
    padding-inline: 1.1rem;
    font-size: var(--text-md);
  }

  .error {
    font-size: var(--text-md);
    font-weight: 600;
  }

  .saved {
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  @media (max-width: 640px) {
    .drop {
      flex-wrap: wrap;
    }

    .drop :global(.choose) {
      flex: 1 0 100%;
    }
  }
</style>
