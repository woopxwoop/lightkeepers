<script lang="ts">
  /** The next 5-star: a wish slot that fills up toward the sure pull. */
  import type { NextPull } from "#lib/pulls/pull-view.js";

  let { next }: { next: NextPull } = $props();

  /** The count sits on the fill once there is room for it there. */
  let filled = $derived(next.part > 0.55);
</script>

<div class="glow">
  <div class="plate" style:--part="{next.part * 100}%">
    <div class="fill"></div>
    <p class:filled>
      <strong>{next.count}</strong>
      <span>of {next.max} pulls</span>
    </p>
  </div>
</div>
<span class="label">Next 5★</span>
{#if next.guarantee}<span class="guarantee">{next.guarantee}</span>{/if}

<style>
  .glow {
    width: 100%;
    filter: drop-shadow(
      0 0 4px color-mix(in srgb, var(--foreground-color) 40%, transparent)
    );
  }

  .plate {
    container-type: inline-size;
    position: relative;
    width: 100%;
    aspect-ratio: 5 / 16;
    background: var(--surface-selected);
    /* The same silhouette as WishSlot. */
    mask: url(/gacha-slot-mask.png) center / 100% 100% no-repeat;
    mask-mode: luminance;
  }

  .fill {
    position: absolute;
    inset: auto 0 0;
    height: var(--part);
    background: color-mix(in srgb, var(--foreground-color) 90%, black);
  }

  p {
    position: absolute;
    /* Never in the narrow tips, which would cut it off. */
    inset: auto 0 max(12%, var(--part) + 2.5%);
    margin: 0;
    padding-inline: 3px;
    font-family: var(--font-display);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  p.filled {
    inset: max(10%, 100% - var(--part) + 3%) 0 auto;
    color: var(--background-color);
  }

  strong {
    display: block;
    font-size: clamp(1.5rem, 40cqi, 2.75rem);
    font-weight: 600;
    line-height: 1;
  }

  p:not(.filled) strong {
    color: var(--display-color);
  }

  p span {
    display: block;
    margin-top: 0.3rem;
    font-size: var(--text-xs);
    font-weight: 600;
    line-height: 1.2;
  }

  .label {
    margin-top: 0.6rem;
    font-family: var(--font-display);
    font-size: var(--text-md);
    font-weight: 600;
  }

  .guarantee {
    margin-top: 0.15rem;
    font-size: var(--text-xs);
    font-weight: 500;
    line-height: 1.2;
  }
</style>
