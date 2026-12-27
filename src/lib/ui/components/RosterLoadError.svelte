<script lang="ts">
  import { rosterSync } from "#lib/app/roster-sync.js";
  import Button from "#lib/ui/components/Button.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
</script>

<EmptyState message="Couldn't load your roster.">
  {#snippet action()}
    <Button variant="secondary" onclick={() => void rosterSync().refresh()}
      >Try again</Button
    >
  {/snippet}
</EmptyState>
