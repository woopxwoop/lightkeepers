<script lang="ts">
  /** How many of a material are missing, and a bar for how many the player has. */
  import Count from "#lib/ui/components/Count.svelte";
  import { moving, type CountMotion } from "#lib/ui/count-motion.svelte.js";

  let {
    left,
    owned,
    needed,
    motion,
  }: {
    left: number;
    /** Without it there is no bar. */
    owned?: number;
    needed: number;
    motion: CountMotion;
  } = $props();

  const has = moving(
    () => owned ?? 0,
    () => motion,
  );
</script>

<strong><Count value={left} {motion} /></strong>
{#if owned !== undefined}
  <span class="bar" class:wide={needed >= 1e6}>
    <span class:some={owned > 0} style:width="{(has.now / needed) * 100}%"
    ></span>
  </span>
{/if}

<style>
  strong {
    font-size: var(--text-base);
    font-weight: 700;
    line-height: 1.2;
  }

  .bar {
    display: block;
    width: 2.75rem;
    height: 3px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--foreground-color) 16%, transparent);
    overflow: hidden;
  }

  .bar.wide {
    width: 4.75rem;
  }

  .bar span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: color-mix(
      in srgb,
      var(--crafting-color) var(--crafting),
      var(--foreground-color)
    );
  }

  .bar .some {
    min-width: 4px;
  }
</style>
