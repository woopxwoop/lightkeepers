<script lang="ts">
  /** How long a win took, and a Theater act's Stella. */
  import type { Fight } from "#lib/boards/battle-fights.js";
  import IconStar from "#lib/ui/icons/IconStar.svelte";

  let { fight }: { fight: Pick<Fight, "seconds" | "stella"> } = $props();
</script>

<span class="time">
  {#if fight.seconds !== null}{fight.seconds}s{/if}
  {#if fight.stella !== null}
    <span class="stella" class:earned={fight.stella}>
      <IconStar size={16} filled={fight.stella} />
      <span class="sr-only">{fight.stella ? "Stella" : "No Stella"}</span>
    </span>
  {/if}
</span>

<style>
  .time {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.35rem;
    font-size: var(--text-sm);
    font-weight: 600;
    white-space: nowrap;
    color: var(--foreground-color);
  }

  .stella {
    color: var(--foreground-mid);
  }

  .earned {
    color: var(--foreground-color);
  }
</style>
