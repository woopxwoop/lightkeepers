/**
 * Films a scene from `scenes.ts` for a patch note's clip. See the README here.
 *
 *   pnpm exec tsx patch-notes/recorder/record.ts <scene>
 *
 * The page runs at quarter speed so no frame is missed. This saves its frames
 * plus where the pointer and the camera go; `render.ts` draws those two.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { BASE, Camera, HEIGHT, SCALE, WIDTH } from "./camera.ts";
import { workDir } from "./recording.ts";
import { scenes } from "./scenes.ts";

const name = process.argv[2] ?? "";
const scene = scenes[name];
if (!scene) throw new Error(`Pick a scene: ${Object.keys(scenes).join(", ")}`);
const dir = workDir(name);
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });

const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: SCALE,
    serviceWorkers: "block",
    baseURL: BASE,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const camera = new Camera(page, dir);
  await camera.open();
  await scene(camera);
  const recording = camera.finish();
  writeFileSync(join(dir, "recording.json"), JSON.stringify(recording));
  const seconds = (recording.end / 1000).toFixed(1);
  console.log(`${name}: ${recording.frames.length} frames, ${seconds} s`);
} finally {
  await browser.close();
}
