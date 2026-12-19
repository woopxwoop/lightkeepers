<script lang="ts">
  /** Who can join, trials first, against the fewest and most allowed. */
  let {
    trials,
    ready,
    required,
    limit,
    friendFills,
  }: {
    /** Opening Characters. The other counts include them. */
    trials: number;
    ready: number;
    required: number;
    limit: number;
    /** The outlined slot, a friend's character, is enough to enter. */
    friendFills: boolean;
  } = $props();
</script>

<div
  class="meter"
  class:short={ready < required && !friendFills}
  role="img"
  aria-label="{ready} ready, {required} to enter, {limit} max"
>
  <div class="bar">
    {#each { length: limit } as _, i (i)}
      <span
        class:filled={i < ready}
        class:trial={i < trials}
        class:friend={i === ready}
      ></span>
    {/each}
  </div>
  <div class="marks">
    <span class="mark enter" style:right="{100 - (100 * required) / limit}%"
      >{required} to enter</span
    >
    <span class="mark" style:right="0">{limit} max</span>
  </div>
</div>

<style>
  .meter {
    --fill: var(--gain-strong);
  }

  .meter.short {
    --fill: var(--fix-strong);
  }

  .bar {
    display: flex;
    gap: 3px;
  }

  .bar span {
    flex: 1;
    height: 0.6rem;
    border-radius: 3px;
    background: var(--control-fill-hover);
  }

  .bar .filled {
    background: var(--fill);
  }

  .bar .trial {
    background: color-mix(in srgb, var(--fill) 45%, var(--background-mid));
  }

  .bar .friend {
    border: 1.5px solid var(--fill);
    background: none;
  }

  .marks {
    position: relative;
    height: 2rem;
    margin-top: 3px;
  }

  /* Each ends under the segment it names, with a tick up to it. */
  .mark {
    position: absolute;
    top: 0;
    padding-top: 0.6rem;
    font-size: var(--text-sm);
    font-weight: 600;
    white-space: nowrap;
  }

  /* Clear of the next label when the two are close. */
  .enter {
    padding-right: 1rem;
  }

  .mark::before {
    content: "";
    position: absolute;
    top: 0;
    right: 0;
    width: 2px;
    height: 0.5rem;
    background: var(--foreground-color);
  }
</style>
