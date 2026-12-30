<script lang="ts">
  import { stageHint } from "#lib/roster/theater-view.js";
  import type { TheaterStage } from "#lib/types/theater.js";
  import ElementEmblem from "#lib/ui/components/ElementEmblem.svelte";

  let { stage }: { stage: TheaterStage } = $props();

  let hints = $derived(stage.hints.map(stageHint));
</script>

{#if stage.elite || hints.length > 0}
  <ul class="hints">
    {#if stage.elite}<li class="hint elite">Elite</li>{/if}
    {#each hints as hint, i (i)}
      {#if hint.kind === "element"}
        <li class="emblem"><ElementEmblem element={hint.element} /></li>
      {:else}
        <li class="hint" class:hazard={hint.kind === "hazard"}>
          {#if hint.kind === "hazard"}<span aria-hidden="true">⚠&nbsp;</span
            >{/if}{hint.label}
        </li>
      {/if}
    {/each}
  </ul>
{/if}

<style>
  .hints {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .emblem {
    display: flex;
  }

  .hint {
    padding: 0.1rem 0.45rem;
    border-radius: var(--radius-sm, 0.35rem);
    background: var(--control-fill);
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--foreground-mid);
  }

  .elite {
    box-shadow: inset 0 0 0 1px var(--display-mid);
    background: none;
    color: var(--foreground-color);
  }

  .hazard {
    padding: 0;
    background: none;
    color: var(--fix-strong);
  }
</style>
