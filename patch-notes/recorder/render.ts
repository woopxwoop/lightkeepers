/**
 * Draws a recording as a patch note's clip: camera, pointer and motion blur.
 *
 *   pnpm exec tsx patch-notes/recorder/render.ts <scene> [seconds]
 *
 * Writes both cuts to `patch-notes/clips/`, each with its first frame and, at
 * `seconds`, the frame people with reduced motion see. Needs ffmpeg on the
 * PATH, or in `FFMPEG`.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import {
  ease,
  TSX_IN_PAGE,
  workDir,
  type Point,
  type Recording,
} from "./recording.ts";

const FPS = 60;
const CUTS = {
  wide: { width: 1280, height: 720 },
  phone: { width: 960, height: 720 },
};
type Kind = keyof typeof CUTS;
type Job = Recording & { kind: Kind; fps: number; out: (typeof CUTS)[Kind] };

/** Runs in a page, for its canvas. Sends each frame to `emit` as a JPEG. */
async function draw(job: Job) {
  const { ease, emit } = window as unknown as {
    ease: (u: number) => number;
    emit: (jpeg: string) => Promise<void>;
  };
  const { kind, out, fps, moves, looks, clicks, end, width: pageWidth } = job;
  const frames = job.frames.sort((a, b) => a[0] - b[0]);
  const canvas = document.createElement("canvas");
  canvas.width = out.width;
  canvas.height = out.height;
  const g = canvas.getContext("2d")!;
  g.imageSmoothingQuality = "high";

  function pointerAt(t: number): Point {
    const move = moves.findLast((m) => m.t0 <= t) ?? moves[0]!;
    const { t0, t1, from, to } = move;
    const u = t1 > t0 ? Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) : 1;
    return from.map((v, i) => v + (to[i]! - v) * ease(u)) as Point;
  }

  // The camera is a critically damped spring, worked out ahead at 480 Hz. It
  // chases [log zoom, x, y], and leans a little towards the pointer.
  const STEPS = 480;
  const STIFF = 6.6;
  const LEAN = 0.07;
  const aspect = out.width / out.height;
  /** Page height in view at zoom 1. */
  const full = Math.min(job.height, pageWidth / aspect);
  const within = (at: number, size: number, max: number) =>
    size >= max ? max / 2 : Math.max(size / 2, Math.min(max - size / 2, at));

  const path: number[][] = [];
  const now = [0, pageWidth / 2, full / 2];
  const speed = [0, 0, 0];
  let current: (typeof looks)[number] | undefined;
  for (let i = 0; i <= (end / 1000) * STEPS; i++) {
    const t = (i / STEPS) * 1000;
    const look = looks.findLast((l) => l.t <= t);
    const cut = look !== current && !!look?.cut;
    current = look;
    const { zoom, at } = look?.[kind] ?? { zoom: 1, at: [now[1]!, now[2]!] };
    const lean = zoom > 1 ? LEAN : 0;
    const [px, py] = pointerAt(t);
    const high = full / zoom;
    const target = [
      Math.log(zoom),
      within(at[0]! + lean * (px - at[0]!), high * aspect, pageWidth),
      within(at[1]! + lean * (py - at[1]!), high, job.height),
    ];
    for (let a = 0; a < 3; a++) {
      if (cut) {
        now[a] = target[a]!;
        speed[a] = 0;
        continue;
      }
      const pull = STIFF * STIFF * (target[a]! - now[a]!);
      speed[a]! += (pull - 2 * STIFF * speed[a]!) / STEPS;
      now[a]! += speed[a]! / STEPS;
    }
    path.push([...now]);
  }

  function cameraAt(t: number) {
    const step =
      path[Math.min(path.length - 1, Math.floor((t / 1000) * STEPS))]!;
    const zoom = Math.exp(step[0]!);
    const high = full / zoom;
    const wide = high * aspect;
    return {
      zoom,
      x: Math.max(0, Math.min(pageWidth - wide, step[1]! - wide / 2)),
      y: Math.max(0, Math.min(job.height - high, step[2]! - high / 2)),
      /** Clip pixels per page pixel. */
      scale: out.height / high,
    };
  }

  const loaded = new Map<string, ImageBitmap>();
  async function pageAt(t: number) {
    const [, file] = frames.findLast((f) => f[0] <= t + 4) ?? frames[0]!;
    let image = loaded.get(file);
    if (!image) {
      image = await createImageBitmap(await (await fetch(file)).blob());
      loaded.set(file, image);
      const [oldest] = loaded.keys();
      if (loaded.size > 4) {
        loaded.get(oldest!)!.close();
        loaded.delete(oldest!);
      }
    }
    return image;
  }

  /** The pointer dips quickly on a click and eases back. */
  function pressAt(t: number) {
    let press = 0;
    for (const click of clicks) {
      const since = t - click;
      if (since >= -20 && since < 70) press = (since + 20) / 90;
      else if (since >= 70 && since < 330)
        press = Math.max(press, 1 - ease((since - 70) / 260));
    }
    return 1 - 0.2 * press;
  }

  const arrow = new Path2D(
    "M0 0 L0 17.2 L4.1 13.4 L6.9 19.9 L9.9 18.6 L7.1 12.2 L12.6 11.7 Z",
  );
  const arrowSize = kind === "wide" ? 1.29 : 1.6;

  async function paint(t: number, alpha: number) {
    const view = cameraAt(t);
    const image = await pageAt(t);
    const k = image.width / pageWidth;
    g.globalAlpha = alpha;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(
      image,
      view.x * k,
      view.y * k,
      (out.width / view.scale) * k,
      (out.height / view.scale) * k,
      0,
      0,
      out.width,
      out.height,
    );
    const [px, py] = pointerAt(t);
    const s = view.scale * arrowSize * view.zoom ** -0.12 * pressAt(t);
    const x = (px - view.x) * view.scale;
    const y = (py - view.y) * view.scale;
    g.setTransform(s, 0, 0, s, x, y);
    g.shadowColor = "rgba(0,0,0,.45)";
    g.shadowBlur = 5 * s;
    g.shadowOffsetY = 1.5 * s;
    g.fillStyle = "#fff";
    g.fill(arrow);
    g.shadowColor = "transparent";
    g.lineWidth = 1.1;
    g.lineJoin = "round";
    g.strokeStyle = "#111";
    g.stroke(arrow);
  }

  const count = Math.round((end / 1000) * fps);
  const fade = Math.round(0.45 * fps);
  const shutter = 1000 / fps;
  let first: ImageBitmap | undefined;
  for (let i = 0; i < count; i++) {
    const t = i * shutter;
    const a = cameraAt(t);
    const b = cameraAt(t + shutter);
    const p = pointerAt(t);
    const q = pointerAt(t + shutter);
    // Motion blur: the more pixels this frame travels, the more it averages.
    const travel =
      Math.hypot((b.x - a.x) * a.scale, (b.y - a.y) * a.scale) +
      Math.abs(b.scale / a.scale - 1) * out.width * 0.5 +
      Math.hypot(q[0] - p[0], q[1] - p[1]) * a.scale;
    const samples = Math.max(1, Math.min(9, Math.ceil(travel / 3)));
    for (let s = 0; s < samples; s++)
      await paint(t + (shutter * s) / samples, 1 / (s + 1));

    // The end fades into the first frame, so the loop has no jump.
    g.setTransform(1, 0, 0, 1, 0, 0);
    first ??= await createImageBitmap(canvas);
    if (i >= count - fade) {
      g.globalAlpha = ease((i - (count - fade) + 1) / fade);
      g.drawImage(first, 0, 0);
    }
    g.globalAlpha = 1;
    await emit(canvas.toDataURL("image/jpeg", 0.97).split(",")[1]!);
  }
}

async function render(name: string, kind: Kind, resultAt: number) {
  const dir = workDir(name);
  const log = readFileSync(join(dir, "recording.json"), "utf8");
  const file = join("patch-notes/clips", `${name}-${kind}`);
  // prettier-ignore
  const ffmpeg = spawn(process.env.FFMPEG ?? "ffmpeg", [
    "-y", "-loglevel", "error",
    "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-",
    "-an", "-vf", "scale=in_range=pc:out_range=tv,format=yuv420p",
    "-c:v", "libx264", "-crf", "24", "-preset", "veryslow", "-tune", "animation",
    "-movflags", "+faststart", `${file}.mp4`,
  ], { stdio: ["pipe", "inherit", "inherit"] });
  const closed = once(ffmpeg, "close");

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route("http://recording.test/**", (route) => {
      const path = new URL(route.request().url()).pathname.slice(1);
      return path
        ? route.fulfill({ path: join(dir, path), contentType: "image/jpeg" })
        : route.fulfill({ contentType: "text/html", body: "<body></body>" });
    });
    await page.goto("http://recording.test/");
    await page.addScriptTag({
      content: `${TSX_IN_PAGE}; window.ease = ${ease}`,
    });
    let sent = 0;
    await page.exposeFunction("emit", async (jpeg: string) => {
      const frame = Buffer.from(jpeg, "base64");
      const still = (end: string) =>
        sharp(frame).webp({ quality: 82 }).toFile(`${file}${end}.webp`);
      if (sent === 0) await still("");
      if (sent === Math.round(resultAt * FPS)) await still("-result");
      sent++;
      if (!ffmpeg.stdin.write(frame)) await once(ffmpeg.stdin, "drain");
    });
    const job: Job = { ...JSON.parse(log), kind, fps: FPS, out: CUTS[kind] };
    await page.evaluate(draw, job);
  } finally {
    ffmpeg.stdin.end();
    await browser.close();
  }
  const [code] = await closed;
  if (code) throw new Error(`ffmpeg exited with ${code}`);
  const size = Math.round(statSync(`${file}.mp4`).size / 1024);
  console.log(`${file}.mp4: ${size} KB`);
}

const [, , name = "", resultAt = "5.6"] = process.argv;
mkdirSync("patch-notes/clips", { recursive: true });
await Promise.all([
  render(name, "wide", Number(resultAt)),
  render(name, "phone", Number(resultAt)),
]);
