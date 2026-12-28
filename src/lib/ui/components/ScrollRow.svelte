<script lang="ts">
  /**
   * A sideways scroller that says it scrolls: a full-strength scrollbar
   * with a visible track, plus a light strip with an arrow on whichever side
   * has more content (click it to scroll). Strips only show while content is
   * actually hidden on that side.
   */
  import type { Snippet } from "svelte";

  let {
    children,
    arrowsBelow = false,
  }: { children: Snippet; arrowsBelow?: boolean } = $props();

  let scroller = $state<HTMLElement>();
  let moreLeft = $state(false);
  let moreRight = $state(false);
  /** Gap below the content (padding + scrollbar), so strips match its height. */
  let below = $state(0);

  function track(el: HTMLElement) {
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      moreLeft = el.scrollLeft > 2;
      moreRight = el.scrollLeft < max - 2;
      const content = el.firstElementChild;
      below = content
        ? Math.max(
            0,
            el.getBoundingClientRect().bottom -
              content.getBoundingClientRect().bottom,
          )
        : 0;
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    // Border box: the scrollbar padding appears after the first measure and
    // only changes the track's outer size.
    resize.observe(el, { box: "border-box" });
    for (const child of el.children) resize.observe(child);
    return () => {
      el.removeEventListener("scroll", update);
      resize.disconnect();
    };
  }

  function nudge(dir: 1 | -1) {
    scroller?.scrollBy({
      left: dir * scroller.clientWidth * 0.7,
      behavior: "smooth",
    });
  }
</script>

<div
  class="scroll-row"
  class:below={arrowsBelow && (moreLeft || moreRight)}
  class:more-left={moreLeft}
  class:more-right={moreRight}
  style="--scroll-row-below: {below}px;"
>
  <div class="scroll-row-track" bind:this={scroller} {@attach track}>
    {@render children()}
  </div>
  <!-- Mouse helpers only: keyboard and touch users scroll the row itself. -->
  <button
    type="button"
    class="nudge nudge-left"
    aria-hidden="true"
    tabindex="-1"
    onclick={() => nudge(-1)}><span class="nudge-arrow">‹</span></button
  >
  <button
    type="button"
    class="nudge nudge-right"
    aria-hidden="true"
    tabindex="-1"
    onclick={() => nudge(1)}><span class="nudge-arrow">›</span></button
  >
</div>

<style>
  .scroll-row {
    position: relative;
    width: 100%;
  }

  .scroll-row-track {
    display: flex;
    width: 100%;
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: auto;
    scrollbar-color: rgb(220 224 230 / 0.7) rgb(255 255 255 / 0.08);
  }

  .more-left .scroll-row-track,
  .more-right .scroll-row-track {
    padding-bottom: 0.6rem;
  }

  .scroll-row-track::-webkit-scrollbar {
    height: 10px;
  }

  .scroll-row-track::-webkit-scrollbar-track {
    border-radius: var(--radius-pill);
    background: rgb(255 255 255 / 0.08);
  }

  .scroll-row-track::-webkit-scrollbar-thumb {
    background: rgb(220 224 230 / 0.7);
    background-clip: padding-box;
  }

  /* Edge strip: the fade and the scroll control are one element, matching
     the content's height so it never covers the scrollbar. A light frost at
     rest; a darker layer eases in on hover (gradients can't transition, so
     the hover tint is its own layer). */
  .nudge {
    position: absolute;
    top: 0;
    bottom: var(--scroll-row-below);
    z-index: 3;
    display: flex;
    align-items: center;
    width: 3.5rem;
    padding: 0 0.55rem;
    border: 0;
    background: none;
    color: var(--foreground-color);
    font-size: 1.75rem;
    line-height: 1;
    text-shadow: 0 1px 3px rgb(0 0 0 / 0.55);
    cursor: pointer;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--motion-duration-slow) var(--motion-ease-out);
  }

  .nudge::before,
  .nudge::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
  }

  .nudge::after {
    opacity: 0;
    transition: opacity 220ms var(--motion-ease-out);
  }

  .nudge-left {
    left: 0;
    justify-content: flex-start;
  }

  .nudge-right {
    right: 0;
    justify-content: flex-end;
  }

  .nudge-left::before {
    background: linear-gradient(90deg, rgb(244 241 232 / 0.2), transparent);
  }

  .nudge-right::before {
    background: linear-gradient(270deg, rgb(244 241 232 / 0.2), transparent);
  }

  .nudge-left::after {
    background: linear-gradient(90deg, rgb(6 14 24 / 0.45), transparent);
  }

  .nudge-right::after {
    background: linear-gradient(270deg, rgb(6 14 24 / 0.45), transparent);
  }

  .nudge:hover::after {
    opacity: 1;
  }

  /* A build card fills the whole track. Leave its numbers clear at every scroll position. */
  @media (max-width: 48rem) {
    .scroll-row.below {
      padding-bottom: 50px;
    }
    .below .scroll-row-track {
      padding-bottom: 0;
    }
    .below .nudge {
      top: auto;
      bottom: 0;
      width: 44px;
      height: 44px;
      justify-content: center;
      background: var(--control-fill);
      border-radius: var(--radius-pill);
    }
    .below .nudge:hover {
      background: var(--control-fill-hover);
    }
    .below .nudge::before,
    .below .nudge::after {
      display: none;
    }
  }
  /* The arrow leans toward the hidden content on hover. */
  .nudge-arrow {
    display: inline-block;
    transition: transform 220ms var(--motion-ease-out);
  }

  .nudge-left:hover .nudge-arrow {
    transform: translateX(-3px);
  }

  .nudge-right:hover .nudge-arrow {
    transform: translateX(3px);
  }

  @media (prefers-reduced-motion: reduce) {
    .nudge,
    .nudge::after,
    .nudge-arrow {
      transition: none;
    }
  }

  .more-left .nudge-left,
  .more-right .nudge-right {
    opacity: 1;
    pointer-events: auto;
  }
</style>
