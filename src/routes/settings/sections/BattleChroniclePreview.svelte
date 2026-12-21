<script lang="ts">
  import { onMount } from "svelte";
  import { importBattleRecords } from "#lib/app/battle-records.js";
  import { authClient } from "#lib/auth-client.js";
  import {
    battleChronicleImportPayload,
    maxBattleChronicleImportBytes,
    type BattleChroniclePayload,
  } from "#lib/boards/battle-chronicle.js";
  import Button from "#lib/ui/components/Button.svelte";
  import SettingsRow from "./SettingsRow.svelte";

  let input = $state<HTMLInputElement | null>(null);
  let payload = $state.raw<BattleChroniclePayload | null>(null);
  const preview = $derived(payload && JSON.stringify(payload, null, 2));
  let importing = $state(false);
  let imported = $state(false);
  const session = authClient.useSession();
  const account = $derived($session.data?.user?.id ?? null);
  let error = $state("");
  let reading = $state(false);
  let ready = $state(false);
  onMount(() => {
    ready = true;
  });

  async function chooseFile(
    event: Event & { currentTarget: HTMLInputElement },
  ) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || reading || importing) return;

    payload = null;
    imported = false;
    error = "";
    if (file.size > maxBattleChronicleImportBytes) {
      error = "Battle Chronicle files must be 1 MB or smaller.";
      return;
    }

    reading = true;
    try {
      const input: unknown = JSON.parse(await file.text());
      payload = battleChronicleImportPayload(input);
    } catch {
      error = "Choose a JSON file saved by the Battle Chronicle refresh.";
    } finally {
      reading = false;
    }
  }

  async function importRecords() {
    if (!payload || !account || importing) return;
    importing = true;
    error = "";
    try {
      await importBattleRecords(account, payload);
      payload = null;
      imported = true;
    } catch (cause) {
      console.error("Battle records import:", cause);
      error = "Couldn’t import. Try again.";
    } finally {
      importing = false;
    }
  }
</script>

<SettingsRow label="Battle Chronicle" hint="Save your endgame teams">
  <Button
    disabled={!ready || reading || importing}
    onclick={() => input?.click()}>Preview Battle Chronicle</Button
  >
  <input
    bind:this={input}
    type="file"
    accept=".json,application/json"
    aria-label="Battle Chronicle refresh file"
    disabled={!ready}
    hidden
    onchange={chooseFile}
  />
</SettingsRow>
{#if error}
  <p role="alert">{error}</p>
{/if}
{#if imported}
  <p role="status">Battles imported.</p>
{/if}
{#if preview}
  <section aria-label="Battle Chronicle data preview">
    <pre>{preview}</pre>
    <div class="preview-actions">
      {#if account}
        <Button
          variant="primary"
          disabled={importing}
          onclick={() => void importRecords()}>Import battles</Button
        >
      {:else}
        <span>Sign in to import.</span>
      {/if}
      <Button disabled={importing} onclick={() => (payload = null)}
        >Clear preview</Button
      >
    </div>
  </section>
{/if}

<style>
  .preview-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  pre {
    max-block-size: 24rem;
    overflow: auto;
    margin-block-end: var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--surface-quiet);
    font-size: var(--text-sm);
  }
</style>
