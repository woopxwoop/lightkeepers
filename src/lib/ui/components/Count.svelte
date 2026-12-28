<script lang="ts">
  /**
   * A number that counts to its new value when `motion` starts. The text is
   * always the final number; the steps are drawn over it, for the eye only.
   */
  import { moving, type CountMotion } from "#lib/ui/count-motion.svelte.js";

  let {
    value,
    motion,
    unit,
  }: {
    value: number;
    motion: CountMotion;
    /** The word after it, for one and for more, so it fits the number shown. */
    unit?: [one: string, more: string];
  } = $props();

  const count = moving(
    () => value,
    () => motion,
  );
  const text = (n: number) =>
    n.toLocaleString("en-US") + (unit ? ` ${unit[n === 1 ? 0 : 1]}` : "");
</script>

<span
  class={["count", { moving: count.now !== value }]}
  data-shown={text(Math.round(count.now))}
  style:--room={count.room}><span>{text(value)}</span></span
>

<style>
  .count {
    display: inline-block;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .moving {
    position: relative;
    margin-left: calc(var(--room) * 1ch);
  }

  .moving > span {
    position: absolute;
    inset: 0;
    overflow: hidden;
    opacity: 0;
  }

  .moving::before {
    content: attr(data-shown);
    /* Screen readers skip it. */
    content: attr(data-shown) / "";
  }
</style>
