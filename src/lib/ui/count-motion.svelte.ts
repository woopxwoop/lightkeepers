import { untrack } from "svelte";
import { prefersReducedMotion } from "svelte/motion";
import {
  COLOR_MS,
  COUNT_MS,
  countEase,
  follow,
  reached,
  room,
} from "#lib/ui/count-motion.js";

/** One clock for everything a switch changes, so it all moves together. */
export class CountMotion {
  turn = $state.raw(0);
  /** How far the counts are, from 0 to 1. */
  count = $state.raw(1);
  /** The same for colors, which are quicker. */
  color = $state.raw(1);
  #frame = 0;

  /** Call this along with the change. Flipping back starts from what shows. */
  start() {
    cancelAnimationFrame(this.#frame);
    this.turn++;
    if (prefersReducedMotion.current || document.hidden) {
      this.count = this.color = 1;
      return;
    }
    this.count = this.color = 0;
    const began = performance.now();
    const step = (now: number) => {
      const past = Math.max(0, now - began);
      this.count = countEase(Math.min(1, past / COUNT_MS));
      this.color = Math.min(1, past / COLOR_MS);
      if (past < COUNT_MS) this.#frame = requestAnimationFrame(step);
    };
    this.#frame = requestAnimationFrame(step);
  }
}

/** A value that follows the clock. Call it while a component is set up. */
export function moving(
  value: () => number,
  motion: () => CountMotion,
  pace: "count" | "color" = "count",
) {
  const next = untrack(() => follow(value(), motion().turn));
  const shown = $derived(next(value(), motion().turn, motion()[pace]));
  return {
    /** What shows now, with decimals. */
    get now() {
      return shown.value;
    },
    get room() {
      return room(shown);
    },
    reached: (needed: number) => reached(shown, needed),
  };
}
