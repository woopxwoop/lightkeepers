<script lang="ts">
  import {
    liveStygianBoard,
    stygianScheduleBoard,
  } from "#lib/stores/boards.js";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import StygianSolutionBoard from "#lib/ui/components/StygianSolutionBoard.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import { resolve } from "$app/paths";

  let { data } = $props();
  let mapping = $derived(data.mapping);
  let schedule = $derived($liveStygianBoard ?? $stygianScheduleBoard);

  let updatedLabel = $derived.by(() => {
    if (!schedule?.openTime) return "";
    return new Date(schedule.openTime).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  });

  let metaParts = $derived(
    [
      schedule?.challengeName,
      updatedLabel
        ? `${$liveStygianBoard ? "Started" : "Updated"} ${updatedLabel}`
        : "",
    ].filter((part): part is string => Boolean(part)),
  );
</script>

{#snippet meta()}
  <p class="page-meta">
    {#each metaParts as part, index (part)}
      {#if index > 0}
        <span class="page-meta-sep" aria-hidden="true">·</span>
      {/if}
      <span>{part}</span>
    {/each}
    {#if metaParts.length > 0}
      <span class="page-meta-sep before-links" aria-hidden="true">·</span>
    {/if}
    <span class="links">
      <a class="back-link text-link" href={resolve("tools/stygian/summary")}
        >Summary</a
      >
      <span class="page-meta-sep" aria-hidden="true">·</span>
      <a class="back-link text-link" href={resolve("tools/stygian/enemies")}
        >Enemy Database</a
      >
    </span>
  </p>
{/snippet}

<PageShell class="gap-5">
  <SectionTabs section="endgame" />
  <h1 class="sr-only">Stygian Onslaught</h1>

  <StygianSolutionBoard {mapping} live={$liveStygianBoard} {meta} />
</PageShell>

<style>
  .page-meta,
  .links {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  /* Phone: too long for one line, so the links get the second. */
  @media (max-width: 30rem) {
    .links {
      flex-basis: 100%;
    }

    .before-links {
      display: none;
    }
  }
</style>
