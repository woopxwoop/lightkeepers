<script lang="ts">
  /** "Your pick" / "Adjusted" on a slot card (ADR-0014). */
  import type { SlotMark } from "#lib/boards/board-pins.js";

  let { mark }: { mark: SlotMark } = $props();
</script>

{#if mark.state}
  <span class="slot-mark" class:slot-mark-pick={mark.state === "pick"}>
    {mark.state === "pick" ? "Your pick" : "Adjusted"}
  </span>
{/if}

<style>
  .slot-mark {
    display: inline-flex;
    align-items: center;
    padding: 0.15rem 0.5rem;
    border-radius: 999px;
    font-family: var(--font-display);
    font-size: var(--text-xs);
    font-weight: 600;
    line-height: 1.3;
    white-space: nowrap;
    color: var(--foreground-color);
    background: color-mix(in srgb, var(--background-color) 70%, transparent);
    border: var(--border-width) solid
      color-mix(in srgb, var(--foreground-color) 40%, transparent);
    backdrop-filter: blur(4px);
  }

  .slot-mark-pick {
    color: var(--background-color);
    background: var(--foreground-color);
    border-color: var(--foreground-color);
  }
</style>
