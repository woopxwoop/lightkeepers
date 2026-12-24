<script lang="ts">
  /**
   * Prototype for ADR-0032, with made-up data. `import.meta.env.DEV` is
   * replaced before bundling, so a build leaves the folder out. `dev` from
   * `$app/env` still ships it as an unused chunk.
   */
  const loading = import.meta.env.DEV
    ? import("./prototype/Prototype.svelte")
    : null;
</script>

{#await loading then loaded}
  {#if loaded}
    <loaded.default />
  {/if}
{/await}
