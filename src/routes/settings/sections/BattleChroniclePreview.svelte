<script lang="ts">
  import { onMount } from "svelte";
  import {
    battleChronicleImportPayload,
    maxBattleChronicleImportBytes,
  } from "#lib/boards/battle-chronicle.js";
  import Button from "#lib/ui/components/Button.svelte";
  import SettingsRow from "./SettingsRow.svelte";

  let input = $state<HTMLInputElement | null>(null);
  let preview = $state("");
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
    if (!file || reading) return;

    preview = "";
    error = "";
    if (file.size > maxBattleChronicleImportBytes) {
      error = "Battle Chronicle files must be 1 MB or smaller.";
      return;
    }

    reading = true;
    try {
      const input: unknown = JSON.parse(await file.text());
      preview = JSON.stringify(battleChronicleImportPayload(input), null, 2);
    } catch {
      error = "Choose a JSON file saved by the Battle Chronicle refresh.";
    } finally {
      reading = false;
    }
  }
</script>

<SettingsRow
  label="Battle Chronicle"
  hint="Review records locally before import."
>
  <Button disabled={!ready || reading} onclick={() => input?.click()}
    >Preview Battle Chronicle</Button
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
{#if preview}
  <section aria-label="Battle Chronicle data preview">
    <pre>{preview}</pre>
    <Button onclick={() => (preview = "")}>Clear preview</Button>
  </section>
{/if}

<style>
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
