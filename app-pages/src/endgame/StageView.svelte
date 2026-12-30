<script lang="ts">
  /** Who is in a fight, or the game's hints for it. */
  import { fallback } from "../image.ts";
  import { iconOf } from "../live.ts";
  import Emblem from "./Emblem.svelte";
  import type { Stage } from "./endgame.ts";

  let { stage, large = false, part }: { stage: Stage; large?: boolean; part: "enemies" | "hints" } = $props();
</script>

{#if part === "enemies"}
  <div class={["enemies", { large }]}>
    {#each stage.enemies as { name, icon } (icon)}
      <span title={name}>
        <img src={iconOf(icon)} alt={name} loading="lazy" draggable="false" onerror={fallback} />
      </span>
    {/each}
  </div>
{:else if stage.elite || stage.hints.length}
  <div class="hints">
    {#if stage.elite}<span class="hint elite">Elite</span>{/if}
    {#each stage.hints as hint, i (i)}
      {#if hint.kind === "element"}
        <Emblem element={hint.element} />
      {:else}
        <span class={["hint", hint.kind]}>{hint.kind === "hazard" ? "⚠ " : ""}{hint.label}</span>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .enemies {
    --size: 2.8571rem;
    display: flex;
    gap: 0.3571rem;
  }
  .large {
    --size: 4rem;
  }
  .enemies span {
    flex: 0 1 var(--size);
    min-width: 0;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: 0.5rem;
    background: var(--control-fill);
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .hints {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4286rem;
  }
  .hint {
    padding: 2px 0.5rem;
    border-radius: 0.2857rem;
    font-size: 0.8571rem;
    font-weight: 600;
    color: var(--foreground-mid);
    background: var(--control-fill);
  }
  .elite {
    color: var(--foreground-color);
    background: none;
    box-shadow: inset 0 0 0 1px var(--display-mid);
  }
  .hazard {
    padding: 0;
    color: var(--fix-strong);
    background: none;
  }
</style>
