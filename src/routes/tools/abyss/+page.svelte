<script lang="ts">
  import { abyssEnemiesBoard, abyssForecastBoard } from "#lib/stores/boards.js";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import AbyssSolutionBoard from "#lib/ui/components/AbyssSolutionBoard.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import { resolve } from "$app/paths";

  let { data } = $props();
  let mapping = $derived(data.mapping);
  let forecast = $derived($abyssForecastBoard);
  let abyssEnemies = $derived(forecast?.enemies ?? $abyssEnemiesBoard);

  let updatedLabel = $derived.by(() => {
    if (!abyssEnemies?.openTime) return "";
    return new Date(abyssEnemies.openTime).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      // Game-server time stored as UTC; a local zone can show the day before.
      timeZone: "UTC",
    });
  });

  let metaParts = $derived(
    [
      abyssEnemies?.buffName
        ? { text: abyssEnemies.buffName, title: "Abyssal Moon blessing" }
        : null,
      updatedLabel
        ? { text: `${forecast ? "Opened" : "Updated"} ${updatedLabel}` }
        : null,
    ].filter((part): part is { text: string; title?: string } => part !== null),
  );
</script>

<PageShell class="gap-6">
  <header class="page-head">
    <SectionTabs section="endgame" />
    <div class="page-head-text">
      <h1 class="page-title">Spiral Abyss</h1>
      <p class="page-meta">
        {#each metaParts as part, index (part.text)}
          {#if index > 0}
            <span class="page-meta-sep" aria-hidden="true">·</span>
          {/if}
          <span title={part.title}>{part.text}</span>
        {/each}
        {#if metaParts.length > 0}
          <span class="page-meta-sep" aria-hidden="true">·</span>
        {/if}

        <a class="back-link" href={resolve("tools/abyss/summary")}>Summary</a>
      </p>
    </div>
  </header>

  <AbyssSolutionBoard {mapping} />
</PageShell>

<style>
  .page-head {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .page-meta {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
</style>
