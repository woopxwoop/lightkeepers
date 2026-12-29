/** A slowed page being filmed, and a log of where the pointer and view go. */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import {
  ease,
  TSX_IN_PAGE,
  type Look,
  type Point,
  type Recording,
} from "./recording.ts";

export const BASE = process.env.CLIP_URL ?? "http://127.0.0.1:5199";
export const WIDTH = 1120;
export const HEIGHT = 840;
export const SCALE = 2.5;
/** How much slower than life the page runs while it is filmed. */
const SLOW = 4;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Slows the page's clocks once `__slow()` is called. Runs in the page. */
function slowClock(slow: number) {
  const realNow = performance.now.bind(performance);
  const frame = requestAnimationFrame.bind(window);
  const timeout = setTimeout.bind(window) as (
    f: TimerHandler,
    ms?: number,
    ...args: unknown[]
  ) => number;
  let from = 0;
  let on = false;
  const now = () => (on ? from + (realNow() - from) / slow : realNow());
  performance.now = now;
  window.requestAnimationFrame = (f) => frame(() => f(now()));
  window.setTimeout = ((f: TimerHandler, ms = 0, ...args: unknown[]) =>
    timeout(f, on ? ms * slow : ms, ...args)) as typeof setTimeout;
  Object.assign(window, {
    __slow() {
      if (on) return;
      from = realNow();
      on = true;
    },
  });
}

/** Films `page`. Time only passes between `roll()` and `pause()`. */
export class Camera {
  readonly page: Page;
  readonly base = BASE;
  readonly #dir: string;
  #cdp!: Awaited<ReturnType<ReturnType<Page["context"]>["newCDPSession"]>>;
  #rolling = false;
  #startedAt = 0;
  #held = 0;
  #pointer: Point = [610, 540];
  readonly #log: Recording = {
    width: WIDTH,
    height: HEIGHT,
    scale: SCALE,
    end: 0,
    frames: [],
    moves: [],
    looks: [],
    clicks: [],
  };

  constructor(page: Page, dir: string) {
    this.page = page;
    this.#dir = dir;
  }

  get #now() {
    return this.#rolling ? (Date.now() - this.#startedAt) / SLOW : this.#held;
  }

  #save(t: number, data: string) {
    const file = `${this.#log.frames.length}.jpg`;
    writeFileSync(join(this.#dir, file), Buffer.from(data, "base64"));
    this.#log.frames.push([t, file]);
  }

  async open() {
    const { page } = this;
    await page.addInitScript(TSX_IN_PAGE);
    await page.addInitScript(slowClock, SLOW);
    const cdp = (this.#cdp = await page.context().newCDPSession(page));
    await cdp.send("Animation.enable");
    cdp.on("Page.screencastFrame", ({ sessionId, metadata, data }) => {
      cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
      if (!this.#rolling) return;
      const t = ((metadata.timestamp ?? 0) * 1000 - this.#startedAt) / SLOW;
      if (t >= this.#held) this.#save(t, data);
    });
    await cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: 100,
      maxWidth: WIDTH * SCALE,
      maxHeight: HEIGHT * SCALE,
      everyNthFrame: 1,
    });
  }

  /** Waits until the page and its images are there, with nothing focused. */
  async ready() {
    const { page } = this;
    await page.waitForLoadState("networkidle");
    await page.waitForFunction(() =>
      [...document.images].every((img) => img.complete && img.naturalWidth),
    );
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await sleep(300);
  }

  async roll() {
    await this.page.mouse.move(...this.#pointer);
    await this.page.evaluate("__slow()");
    await this.#cdp.send("Animation.setPlaybackRate", {
      playbackRate: 1 / SLOW,
    });
    const { data } = await this.#cdp.send("Page.captureScreenshot", {
      format: "jpeg",
      quality: 100,
    });
    this.#save(this.#held, data);
    this.#startedAt = Date.now() - this.#held * SLOW;
    this.#rolling = true;
  }

  /** What happens until the next `roll()` is left out of the clip. */
  pause() {
    this.#held = this.#now;
    this.#rolling = false;
  }

  wait(ms: number) {
    return sleep(ms * SLOW);
  }

  /** Puts the pointer somewhere without showing it travel. */
  place(at: Point) {
    const t = this.#now;
    this.#log.moves.push({ t0: t, t1: t, from: at, to: at });
    this.#pointer = at;
  }

  async move(to: Point, ms = 750) {
    const from = this.#pointer;
    const t0 = this.#now;
    this.#log.moves.push({ t0, t1: t0 + ms, from, to });
    let sending = false;
    for (let u = 0; u < 1; await sleep(30)) {
      u = Math.min(1, (this.#now - t0) / ms);
      // Waiting for each move would let a slow one stall the pointer.
      if (sending && u < 1) continue;
      sending = true;
      const at = from.map((v, i) => v + (to[i]! - v) * ease(u)) as Point;
      const sent = () => (sending = false);
      this.page.mouse.move(...at).then(sent, sent);
    }
    this.#pointer = to;
  }

  /** Shows a press where the pointer is; `false` only draws it. */
  async click(real = true) {
    this.#log.clicks.push(this.#now);
    await this.wait(70);
    if (!real) return;
    await this.page.mouse.down();
    await this.page.mouse.up();
  }

  /** Glides to a spot, or starts there with `cut`. */
  look(wide: Look["wide"], phone = wide, cut = false) {
    this.#log.looks.push({ t: this.#now, wide, phone, cut });
  }

  /** Back to where every clip starts, so its loop has no jump. */
  async home() {
    const middle = WIDTH / 2;
    this.look(
      { zoom: 1, at: [middle, 315] },
      { zoom: 1, at: [middle, HEIGHT / 2] },
    );
    await this.move([610, 540], 850);
    await this.wait(750);
  }

  finish(): Recording {
    this.pause();
    this.#log.end = this.#held;
    return this.#log;
  }
}

/** A point inside an element, as fractions of its size. */
export async function pointIn(
  target: Locator,
  fx = 0.5,
  fy = 0.5,
): Promise<Point> {
  const box = (await target.boundingBox())!;
  return [box.x + box.width * fx, box.y + box.height * fy];
}
