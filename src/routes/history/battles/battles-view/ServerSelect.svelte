<script lang="ts">
  /** Which game account, when more than one has battles saved. */
  import Select from "#lib/ui/components/Select.svelte";
  import { battlesState } from "./battles-state.svelte.js";

  const battles = battlesState();

  const NAMES = {
    os_usa: "America",
    os_euro: "Europe",
    os_asia: "Asia",
    os_cht: "TW/HK/MO",
  };
</script>

{#if battles.servers.length > 1}
  <Select
    aria-label="Game server"
    fit="value"
    options={battles.servers.map((value) => ({ value, label: NAMES[value] }))}
    bind:value={() => battles.server, battles.pickServer}
  />
{/if}
