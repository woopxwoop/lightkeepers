<script lang="ts">
  import { page } from "$app/state";
  import AccountPanel from "#lib/ui/components/settings/AccountPanel.svelte";
  import { settingsTabFromSearch } from "#lib/ui/nav-links.js";
  import DisplayPanel from "./panels/DisplayPanel.svelte";

  let tab = $derived(settingsTabFromSearch(page.url.searchParams));
</script>

{#if tab === "display"}
  <DisplayPanel />
{:else}
  <AccountPanel />
{/if}
