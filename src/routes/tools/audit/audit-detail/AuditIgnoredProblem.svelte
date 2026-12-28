<script lang="ts">
  /** Says when the ignored list couldn't be saved or read, and tries again. */
  import type { Ignored } from "#lib/app/ignored.svelte.js";

  let { ignored }: { ignored: Ignored } = $props();
</script>

{#if ignored.problem}
  <p class="ignored-problem" role="alert">
    {ignored.problem === "save"
      ? "Couldn’t save who you ignore."
      : "Couldn’t load who you ignore."}
    <button type="button" class="text-link" onclick={ignored.retry}
      >Try again</button
    >
  </p>
{/if}

<style>
  .ignored-problem {
    font-size: var(--text-sm);
  }

  .ignored-problem button {
    cursor: pointer;
  }
</style>
