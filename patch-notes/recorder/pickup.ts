/**
 * Films the desktop app's pickup card for `/app`. See the README here.
 *
 *   APP_UI=<folder>/app/ui pnpm exec tsx patch-notes/recorder/pickup.ts
 *
 * The card is the app's own page. Its animations are stepped one frame at a
 * time, so none is missed. The clip starts and ends on the finished card, which
 * is also its picture.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { statSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { getSiteBackgroundUrl, getUiAssetUrl } from "../../src/lib/utils.ts";
import { TSX_IN_PAGE } from "./recording.ts";

const ui = process.env.APP_UI;
if (!ui) throw new Error("Set APP_UI to the app's app/ui folder");

const FILE = "static/desktop-app/pickup";
const FPS = 60;
const OUT = { width: 1280, height: 720 };
/** The game's screen, and the part of it in the clip. */
const SCREEN = { width: 1600, height: 900 };
const SHOT = { x: 560, y: 0, width: 480, height: 270 };

/** When each count shows, in ms. `null` closes the card. */
const PICKUPS: [at: number, held: number | null][] = [
  [0, 165],
  [1700, 166],
  [2750, 167],
  [3800, 168],
  [6700, null],
];
const LENGTH = 7300;
/** The finished card, at rest. */
const START = 5700;

const ITEM = {
  name: "Qingxin",
  icon: getUiAssetUrl("UI_ItemIcon_100031"),
  needed: 168,
  gain: 1,
};

/** Stands in for the app, and for the clock its animations run on. */
function pretendApp() {
  type Hear = (event: { payload: unknown }) => void;
  const heard: Record<string, Hear> = {};
  const began = new Map<Animation, number>();
  Object.assign(window, {
    __TAURI__: {
      core: { invoke: async () => null },
      event: {
        listen: async (name: string, hear: Hear) => (heard[name] = hear),
      },
    },
    appReady: () => "card" in heard,
    async step(t: number, cards: unknown[]) {
      for (const payload of cards) heard.card!({ payload });
      for (const animation of document.getAnimations()) {
        if (animation.playState === "finished") continue;
        if (!began.has(animation)) began.set(animation, t);
        animation.pause();
        const at = t - began.get(animation)!;
        // Finishing it also tells the page to clean up.
        if (at >= Number(animation.effect!.getComputedTiming().endTime))
          animation.finish();
        else animation.currentTime = at;
      }
      await Promise.all([...document.images].map((image) => image.decode()));
    },
  });
}
type AppPage = {
  appReady(): boolean;
  step(t: number, cards: unknown[]): Promise<void>;
};

// prettier-ignore
const ffmpeg = spawn(process.env.FFMPEG ?? "ffmpeg", [
  "-y", "-loglevel", "error",
  "-f", "image2pipe", "-c:v", "png", "-framerate", String(FPS), "-i", "-",
  "-an", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
  "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
  "-c:v", "libx264", "-crf", "23", "-preset", "veryslow", "-tune", "animation",
  "-movflags", "+faststart", `${FILE}.mp4`,
], { stdio: ["pipe", "inherit", "inherit"] });
const closed = once(ffmpeg, "close");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: SCREEN,
    deviceScaleFactor: OUT.width / SHOT.width,
    reducedMotion: "no-preference",
  });
  await page.addInitScript(TSX_IN_PAGE);
  await page.addInitScript(pretendApp);
  await page.route("http://app.test/**", (route) =>
    route.fulfill({ path: join(ui, new URL(route.request().url()).pathname) }),
  );
  await page.goto("http://app.test/overlay.html");
  // The site's art in place of the game, sized to the clip.
  await page.addStyleTag({
    content: `html::before {
      content: "";
      position: fixed;
      z-index: -1;
      left: ${SHOT.x}px;
      top: ${SHOT.y}px;
      width: ${SHOT.width}px;
      height: ${SHOT.height}px;
      background: url("${getSiteBackgroundUrl()}") 60% 70% / 150%;
    }`,
  });
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => (window as unknown as AppPage).appReady());

  // One round off camera, then the clip: from one finished card to the next.
  const count = (ms: number) => Math.round((ms / 1000) * FPS);
  const first = count(START);
  const length = count(LENGTH);
  for (let frame = 0; frame < first + length; frame++) {
    const cards = PICKUPS.filter(([at]) => count(at) === frame % length).map(
      ([, held]) => held && { ...ITEM, held },
    );
    await page.evaluate(
      ([t, cards]) => (window as unknown as AppPage).step(t, cards),
      [(frame / FPS) * 1000, cards] as const,
    );
    if (frame < first) continue;
    const png = await page.screenshot({ clip: SHOT, animations: "allow" });
    if (frame === first)
      await sharp(png).webp({ quality: 84 }).toFile(`${FILE}.webp`);
    if (!ffmpeg.stdin.write(png)) await once(ffmpeg.stdin, "drain");
  }
} finally {
  ffmpeg.stdin.end();
  await browser.close();
}
const [code] = await closed;
if (code) throw new Error(`ffmpeg exited with ${code}`);
console.log(
  `${FILE}.mp4: ${Math.round(statSync(`${FILE}.mp4`).size / 1024)} KB`,
);
