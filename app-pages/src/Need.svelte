<script lang="ts">
  /** One material: how many the player has of how many the goals need. */
  import Count from "#lib/ui/components/Count.svelte";
  import { moving, type CountMotion } from "#lib/ui/count-motion.svelte.js";
  import { fallback } from "./image.ts";
  import type { Need } from "./planner.ts";

  let {
    need,
    motion,
    single = false,
  }: {
    need: Need;
    motion: CountMotion;
    /** The only one on its card, which gives it the whole width. */
    single?: boolean;
  } = $props();

  let { name, icon, held, needed } = $derived(need);
  const has = moving(
    () => held,
    () => motion,
  );
  let met = $derived(has.reached(needed));
  const text = (n: number) => n.toLocaleString("en-US");
</script>

<div
  class={["need", { single }]}
  role="img"
  title={name}
  aria-label="{name}: {text(held)} of {text(needed)}"
  style:--met={met}
>
  <img src={icon} alt="" draggable="false" onerror={fallback} />
  <span class="amount">
    {#if met > 0}
      <span class="tick">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
      </span>
    {/if}
    <span><b><Count value={held} {motion} /></b>/{text(needed)}</span>
  </span>
  <span class="bar"><span style:scale="{Math.min(1, has.now / needed)} 1"></span></span>
</div>

<style>
  /* --met goes from 0 to 1 as the count gets to what is needed. */
  .need {
    display: grid;
    /* A long count must not widen its bar. */
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    gap: 0.2857rem;
    font-size: 0.9286rem;
    color: var(--foreground-quiet);
  }
  img {
    width: 2.8571rem;
    height: 2.8571rem;
    object-fit: contain;
    opacity: calc(1 - 0.5 * var(--met));
  }
  .amount {
    display: flex;
    align-items: center;
    white-space: nowrap;
  }
  .tick {
    flex: none;
    width: calc(1.1429rem * var(--met));
    overflow: hidden;
    opacity: var(--met);
  }
  svg {
    display: block;
    width: 0.9286rem;
    stroke-width: 3;
    color: var(--done);
    transform: scale(calc(0.5 + 0.5 * var(--met)));
  }
  b {
    font-weight: 700;
    color: color-mix(in srgb, var(--foreground-quiet) calc(100% * var(--met)), var(--foreground-color));
  }
  .bar {
    width: 100%;
    height: 0.2143rem;
    border-radius: 0.1429rem;
    overflow: hidden;
    background: var(--control-fill-hover);
  }
  .bar span {
    display: block;
    height: 100%;
    transform-origin: left;
    background: color-mix(in srgb, var(--done) calc(100% * var(--met)), var(--display-color));
  }
  .single {
    grid-template-columns: 2.8571rem minmax(0, 1fr);
    justify-items: start;
    column-gap: 0.8571rem;
    font-size: 1rem;
  }
  .single img {
    grid-row: span 2;
  }
  .single .amount {
    align-self: end;
  }
</style>
