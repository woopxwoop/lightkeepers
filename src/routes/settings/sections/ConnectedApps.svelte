<script lang="ts">
  /** Computers connected through the companion app, each with Disconnect. */
  import { onMount } from "svelte";
  import {
    disconnectApp,
    loadConnectedApps,
    type ConnectedApp,
  } from "#lib/app/app-connect.js";
  import { syncKeyUse } from "#lib/app/sync-key.js";
  import Button from "#lib/ui/components/Button.svelte";
  import SettingsRow from "./SettingsRow.svelte";

  let { account }: { account: string } = $props();

  let apps = $state.raw<ConnectedApp[]>([]);
  let busy = $state(false);
  let error = $state("");

  async function run(failure: string, action: () => Promise<void>) {
    busy = true;
    error = "";
    try {
      await action();
    } catch (err) {
      console.error("Connected apps:", err);
      error = failure;
    } finally {
      busy = false;
    }
  }

  const disconnect = (id: string) =>
    run("Couldn’t disconnect it. Try again.", async () => {
      await disconnectApp(account, id);
      apps = apps.filter((app) => app.id !== id);
    });

  const load = () =>
    run("Couldn’t load your connected computers.", async () => {
      apps = await loadConnectedApps();
    });

  onMount(() => {
    void load();
    // The app connects in another tab.
    const onVisible = () => {
      if (!document.hidden && !busy) void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  });
</script>

{#each apps as app (app.id)}
  <SettingsRow label={app.name} hint="Companion app · {syncKeyUse(app)}">
    <Button
      disabled={busy}
      aria-label="Disconnect {app.name}"
      onclick={() => void disconnect(app.id)}
    >
      Disconnect
    </Button>
  </SettingsRow>
{/each}
{#if error}<p role="alert">{error}</p>{/if}

<style>
  p {
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }
</style>
