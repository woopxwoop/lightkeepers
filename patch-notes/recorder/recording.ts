/** What `record.ts` hands to `render.ts`. Times are in ms of the finished clip. */
import { tmpdir } from "node:os";
import { join } from "node:path";

export type Point = [x: number, y: number];

/** Where to look from `t` on. `zoom` 1 is the whole page. */
export type Look = {
  t: number;
  wide: { zoom: number; at: Point };
  phone: { zoom: number; at: Point };
  /** A new page: start there instead of gliding. */
  cut: boolean;
};

export type Recording = {
  width: number;
  height: number;
  scale: number;
  end: number;
  frames: [t: number, file: string][];
  moves: { t0: number; t1: number; from: Point; to: Point }[];
  looks: Look[];
  clicks: number[];
};

export const workDir = (clip: string) =>
  join(tmpdir(), "lightkeepers-clips", clip);

/** Slow at both ends, for the hand and for fades. */
export const ease = (u: number) => u * u * u * (u * (u * 6 - 15) + 10);

/** tsx wraps named functions in a helper that pages don't have. */
export const TSX_IN_PAGE = "globalThis.__name ??= (f) => f";
