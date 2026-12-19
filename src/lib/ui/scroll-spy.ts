/**
 * Scroll-spy for in-page section indexes (the character kit panel).
 *
 * The active section is the last one whose top has passed a reading line near
 * the top of the scroll area, or just below where a jump lands if that is
 * lower; at the very bottom it is the last section, which
 * may be too short to ever reach the line. Works in the window or inside a
 * scrolling drawer (the nearest scrolling ancestor of `root`).
 */

/** Reading line: this far below the top of the scroll area, at most 25% down. */
const READING_LINE_PX = 160;

/** Scrolling this far back from a jump still counts as its section. */
const JUMP_SLACK_PX = 16;

/**
 * Distance of the reading line from the top of the scroll area. `jumpOffset`
 * is the sections' `scroll-margin-top`: a line above it would hand a section
 * just jumped to back to the one before it.
 */
export function readingLine(viewHeight: number, jumpOffset: number): number {
  return Math.max(
    Math.min(READING_LINE_PX, viewHeight * 0.25),
    jumpOffset + JUMP_SLACK_PX,
  );
}

/**
 * Pure choice of the active section. `tops` are the sections' top edges in
 * document order (viewport px; `undefined` for a section not in the DOM).
 */
export function pickActiveSection(
  ids: readonly string[],
  tops: readonly (number | undefined)[],
  line: number,
  atBottom: boolean,
): string | null {
  if (ids.length === 0) return null;
  if (atBottom) return ids[ids.length - 1];
  let current = ids[0];
  ids.forEach((id, i) => {
    const top = tops[i];
    if (top !== undefined && top <= line) current = id;
  });
  return current;
}

/** Nearest scrolling ancestor, or null for the window. */
export function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const overflowY = getComputedStyle(p).overflowY;
    if (overflowY === "auto" || overflowY === "scroll") return p;
  }
  return null;
}

export type ScrollSpy = {
  /**
   * Hold the current highlight (after an index click) until the user scrolls
   * themselves: the smooth scroll the click starts doesn't count.
   */
  pause(): void;
  destroy(): void;
};

export function watchScrollSpy(opts: {
  root: HTMLElement;
  ids: readonly string[];
  onActive: (id: string) => void;
}): ScrollSpy {
  const { root, ids, onActive } = opts;
  const scroller = scrollParent(root);
  const target: HTMLElement | Window = scroller ?? window;
  let frame = 0;
  let paused = false;

  const update = () => {
    frame = 0;
    if (paused) return;
    const viewTop = scroller ? scroller.getBoundingClientRect().top : 0;
    const viewHeight = scroller ? scroller.clientHeight : window.innerHeight;
    const atBottom = scroller
      ? scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
      : window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 2;
    const sections = ids.map((id) => document.getElementById(id));
    const first = sections.find((section) => section !== null);
    const jumpOffset = first
      ? parseFloat(getComputedStyle(first).scrollMarginTop) || 0
      : 0;
    const active = pickActiveSection(
      ids,
      sections.map((section) => section?.getBoundingClientRect().top),
      viewTop + readingLine(viewHeight, jumpOffset),
      atBottom,
    );
    if (active) onActive(active);
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  const resume = () => {
    if (!paused) return;
    paused = false;
    schedule();
  };

  schedule();
  target.addEventListener("scroll", schedule, { passive: true });
  target.addEventListener("wheel", resume, { passive: true });
  target.addEventListener("touchmove", resume, { passive: true });
  window.addEventListener("keydown", resume);
  window.addEventListener("resize", schedule);

  return {
    pause() {
      paused = true;
    },
    destroy() {
      if (frame) cancelAnimationFrame(frame);
      target.removeEventListener("scroll", schedule);
      target.removeEventListener("wheel", resume);
      target.removeEventListener("touchmove", resume);
      window.removeEventListener("keydown", resume);
      window.removeEventListener("resize", schedule);
    },
  };
}
