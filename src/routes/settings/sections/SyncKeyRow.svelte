<script lang="ts">
  /** Create, copy once, or revoke the key for a companion app. */
  import { onMount } from "svelte";
  import {
    createSyncKey,
    loadSyncKeyInfo,
    revokeSyncKey,
    syncKeyUse,
    type SyncKeyInfo,
  } from "#lib/app/sync-key.js";
  import Button from "#lib/ui/components/Button.svelte";
  import SettingsRow from "./SettingsRow.svelte";

  let { account }: { account: string } = $props();

  let info = $state<SyncKeyInfo | null>(null);
  /** The new key, kept only until this page is left. */
  let key = $state("");
  let copied = $state(false);
  let busy = $state(true);
  let loaded = $state(false);
  let error = $state("");

  // Keys made earlier gain each new access, so say what a key can do whether
  // or not one exists.
  const access =
    "Lets a companion app update your roster and battle records, and read planner goals";
  const hint = $derived(info ? `${access} · ${syncKeyUse(info)}` : access);

  async function run(failure: string, action: () => Promise<void>) {
    busy = true;
    error = "";
    try {
      await action();
    } catch (err) {
      console.error("Sync key:", err);
      error = failure;
    } finally {
      busy = false;
    }
  }

  const load = () =>
    run("Couldn’t load your sync key.", async () => {
      info = await loadSyncKeyInfo();
      loaded = true;
    });

  const create = () =>
    run("Couldn’t create a key. Try again.", async () => {
      const made = await createSyncKey(account);
      key = made.key;
      info = made.info;
      copied = false;
    });

  const revoke = () =>
    run("Couldn’t revoke the key. Try again.", async () => {
      await revokeSyncKey(account);
      key = "";
      info = null;
    });

  async function copy() {
    try {
      await navigator.clipboard.writeText(key);
      copied = true;
      error = "";
    } catch {
      error = "Couldn’t copy. Select the key instead.";
    }
  }

  onMount(() => void load());
</script>

<SettingsRow label="Sync key" {hint}>
  {#if !loaded}
    {#if error}<Button disabled={busy} onclick={() => void load()}>Retry</Button
      >{/if}
  {:else if info}
    <Button disabled={busy} onclick={() => void revoke()}>Revoke</Button>
  {:else}
    <Button disabled={busy} onclick={() => void create()}>Create</Button>
  {/if}
</SettingsRow>
<p class="key-note">
  Unofficial. HoYoverse doesn't allow third-party tools. Use at your own risk.
</p>

{#if key}
  <div class="key">
    <input
      class="key-value"
      readonly
      value={key}
      aria-label="New sync key"
      onfocus={(event) => event.currentTarget.select()}
    />
    <Button onclick={() => void copy()}>{copied ? "Copied" : "Copy"}</Button>
    <p class="key-note">Copy it now. It won’t be shown again.</p>
  </div>
{/if}
{#if error}<p class="key-note" role="alert">{error}</p>{/if}

<style>
  .key {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .key-value {
    flex: 1 1 12rem;
    min-width: 0;
    padding: 0.4rem 0.6rem;
    border: none;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    color: var(--foreground-color);
    font-family: monospace;
    font-size: var(--text-sm);
  }

  .key-note {
    flex-basis: 100%;
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }
</style>
