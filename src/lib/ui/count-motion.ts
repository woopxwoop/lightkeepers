/**
 * How a count moves to a new value when the player flips a switch. Pure, so it
 * can be tested; `count-motion.svelte.ts` runs it.
 */
import { cubicOut } from "svelte/easing";

export const COUNT_MS = 550;
/** Colors change with the switch, so the mix of the two is barely seen. */
export const COLOR_MS = 230;
export const countEase = cubicOut;

/** What a count shows, between the two values it is moving between. */
export type Shown = { value: number; low: number; high: number };

/**
 * Remembers what one count shows. It moves only when `turn` changed with the
 * value. Any other change, such as a pickup or another goal, shows at once.
 */
export function follow(start: number, startTurn: number) {
  let turn = startTurn;
  let from = start;
  let to = start;
  let shown: Shown = { value: start, low: start, high: start };

  return (value: number, nextTurn: number, progress: number): Shown => {
    let { low, high } = shown;
    if (nextTurn !== turn) {
      turn = nextTurn;
      from = shown.value;
      if (value !== to)
        [low, high] = [Math.min(to, value), Math.max(to, value)];
      to = value;
    } else if (value !== to) {
      from = to = value;
    }
    shown =
      from === to || progress >= 1
        ? { value: to, low: to, high: to }
        : { value: from + (to - from) * progress, low, high };
    return shown;
  };
}

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Next to a digit's width. */
export const COMMA = 0.49;

/**
 * Space to keep in front of the count, in digits. It opens before a digit
 * appears and closes after one has gone, so nothing beside the count jumps.
 */
export function room({ value, low, high }: Shown): number {
  let digits = 0;
  // 9.5 already reads as 10.
  for (let ten = 10; ten - 0.5 <= high; ten *= 10) {
    const appears = ten - 0.5;
    if (value >= appears) continue;
    const width = Math.log10(ten) % 3 === 0 ? 1 + COMMA : 1;
    digits += width * smooth((value - low) / (appears - low));
  }
  return digits;
}

/** From 0 to 1 as the count gets to `needed`: the tick and the done color. */
export function reached({ value, low, high }: Shown, needed: number): number {
  if (low >= needed) return 1;
  if (high < needed) return 0;
  return smooth(((value - low) / (high - low) - 0.45) / 0.55);
}
