/**
 * What happens in each clip. Made-up accounts only: every account request is
 * answered here, never by a server.
 */
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { installApiMocks } from "../../tests/helpers.ts";
import { pointIn, type Camera } from "./camera.ts";
import type { Look } from "./recording.ts";

const MORA = 202;
/** Yelan's and Bennett's common drops, so the Enemies tab has some of each. */
const DROPS = { 114001: 3, 114002: 5, 114003: 1 };

const LEVELS: Record<string, number> = {
  Furina: 90,
  Yelan: 70,
  Bennett: 80,
  Kazuha: 80,
  Hutao: 60,
};
const talents = (n: number) => ({ normal: n, skill: n, burst: n });
const at = (level: number, ascension: number, talent: number) => ({
  level,
  ascension,
  talents: talents(talent),
});
const ROSTER = Object.entries(LEVELS).map(([name_id, level]) => ({
  name_id,
  isOwned: true,
  progress: {
    ...at(level, level >= 80 ? 6 : 4, 6),
    constellation: 1,
    weapon: null,
  },
}));
const GOALS = [
  {
    id: "g1",
    kind: "character",
    name_id: "Yelan",
    starred: true,
    start: at(70, 4, 6),
    target: at(90, 6, 9),
  },
  {
    id: "g2",
    kind: "character",
    name_id: "Bennett",
    start: at(80, 6, 6),
    target: at(90, 6, 10),
  },
  {
    id: "g3",
    kind: "weapon",
    weapon_id: 11401,
    start: { level: 20, ascension: 1 },
    target: { level: 90, ascension: 6 },
  },
];

type Materials = Record<string, { name?: string; craftIntoId?: number }>;

async function gameMaterials(base: string): Promise<Materials> {
  const res = await fetch(`${base}/api/upgrade-costs`);
  if (!res.ok) throw new Error(`/api/upgrade-costs: HTTP ${res.status}`);
  return (await res.json()).materials;
}

/** `low` of everything that crafts into something, `high` of the rest. */
function amounts(materials: Materials, low: number, high: number) {
  const have: Record<string, number> = {};
  for (const [id, m] of Object.entries(materials))
    have[id] = m.craftIntoId ? low : high;
  return { ...have, [MORA]: 3_900_000, ...DROPS };
}

/** The usual API mocks, with nothing saved in the browser yet. */
async function guest(page: Page, goals?: unknown[]) {
  // Before the mocks, which save an old-style roster when there is none.
  await page.addInitScript((goals) => {
    const seed = (key: string, value: unknown) =>
      localStorage.getItem(key) ??
      localStorage.setItem(key, JSON.stringify(value));
    seed("lk:roster:guest", {});
    if (goals)
      seed("lk:goals:guest", {
        v: 1,
        data: { version: 1, goals, selectedId: null },
        dirty: false,
        server: { state: "unseen" },
      });
  }, goals);
  await installApiMocks(page);
}

async function signedIn(page: Page, have: Record<string, number>) {
  await guest(page);
  const updatedAt = new Date().toISOString();
  const replies: Record<string, object> = {
    "auth/get-session*": {
      user: { id: "u1", name: "Test Player", email: "test@example.com" },
      session: { id: "s1", userId: "u1" },
    },
    "sync/apps": { apps: [] },
    "audit-ignored": { account: "u1", rev: null, ignored: [] },
    "calculator-goals": { account: "u1", goals: GOALS, rev: "1" },
    roster: { account: "u1", roster: ROSTER, rev: updatedAt },
    "roster/materials": {
      account: "u1",
      saved: { materials: have, updatedAt },
      removedAt: null,
    },
  };
  for (const [path, json] of Object.entries(replies))
    await page.route(`**/api/${path}`, (route) => route.fulfill({ json }));
}

/** The Planner's materials list. */
const LIST: [Look["wide"], Look["phone"]] = [
  { zoom: 1.9, at: [766, 340] },
  { zoom: 1.97, at: [766, 378] },
];

export const scenes: Record<string, (c: Camera) => Promise<void>> = {
  async "planner-materials"(c) {
    const { page } = c;
    const have = amounts(await gameMaterials(c.base), 24, 31);
    await guest(page, GOALS);
    await page.goto("/tools/planner");
    await c.ready();
    const add = page.getByRole("link", { name: "Add your materials" });
    const addAt = await pointIn(add, 0.5, 0.65);

    await c.roll();
    await c.wait(450);
    const moving = c.move(addAt, 850);
    await c.wait(250);
    c.look(...LIST);
    await moving;
    await c.wait(200);
    await c.click(false);
    await c.wait(70);
    c.pause();

    await add.click();
    await page.waitForURL(/settings/);
    await c.ready();
    const pick = page.getByRole("button", { name: "Choose file" });
    const [x, y] = await pointIn(pick);
    const [mx, my] = await pointIn(page.locator("#import"));
    c.look(
      { zoom: 1.45, at: [mx, my] },
      { zoom: 1.48, at: [mx, my + 40] },
      true,
    );
    c.place([x + 150, y + 95]);
    await c.roll();
    await c.wait(300);
    await c.move([x, y], 600);
    await c.wait(120);
    await c.click(false);
    await c.wait(330);
    c.pause();

    // Off camera: the file goes in and the import finishes.
    const materials: Record<string, number> = {};
    const all = await gameMaterials(c.base);
    for (const [id, count] of Object.entries(have))
      if (all[id]?.name) materials[goodKey(all[id].name)] = count;
    const file = {
      format: "GOOD",
      version: 2,
      source: "test",
      materials,
      weapons: [],
      artifacts: [],
      characters: ["Bennett", "Yelan", "Furina"].map((key) => ({
        key,
        level: LEVELS[key],
        constellation: 1,
        ascension: LEVELS[key]! >= 80 ? 6 : 4,
        talent: { auto: 6, skill: 6, burst: 6 },
      })),
    };
    await page.getByLabel("GOOD file", { exact: true }).setInputFiles({
      name: "good.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(file)),
    });
    await page.getByText(/^Imported \d/).waitFor();
    await page.goto("/tools/planner");
    await c.ready();

    c.look(...LIST, true);
    c.place([800, 300]);
    await c.roll();
    await c.wait(300);
    await c.move([1010, 420], 900);
    await c.wait(1300);
    await c.home();
  },

  async "planner-craft"(c) {
    const { page } = c;
    await signedIn(page, amounts(await gameMaterials(c.base), 75, 14));
    await page.goto("/tools/planner");
    await c.ready();
    await page.getByRole("tab", { name: /^Enemies/ }).click();
    await c.ready();
    const craft = page.getByRole("switch", { name: "Craft spare materials" });
    const craftAt = await pointIn(craft, 0.9, 0.6);

    await c.roll();
    await c.wait(450);
    const moving = c.move(craftAt, 850);
    await c.wait(250);
    c.look(...LIST);
    await moving;
    await c.wait(220);
    await c.click();
    await c.wait(1500);
    await c.move([1012, 470], 800);
    await c.wait(1100);
    await c.move(craftAt, 700);
    await c.wait(150);
    await c.click();
    await c.wait(500);
    await c.home();
  },

  async codes(c) {
    const { page } = c;
    await signedIn(page, amounts(await gameMaterials(c.base), 75, 14));
    // Never a real code: they expire, and the clip doesn't.
    let example = readFileSync(
      "src/lib/codes/redemption-codes.example.json",
      "utf8",
    );
    const madeUp = ["EXAMPLECODE", "ANOTHEREXAMPLE", "ONEMOREEXAMPLE"];
    const real: string[] = JSON.parse(example).codes.flatMap(
      (entry: { codes: string[] }) => entry.codes,
    );
    for (const [i, code] of real.entries())
      example = example.replaceAll(code, madeUp[i] ?? `EXAMPLE${i + 1}`);
    const json = {
      ...JSON.parse(example),
      updatedAt: new Date().toISOString(),
    };
    await page.route("**/api/codes", (route) => route.fulfill({ json }));
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/tools/planner");
    await c.ready();
    const button = page.getByRole("button", { name: "Codes", exact: true });
    const [bx, by] = await pointIn(button.first(), 0.5, 0.62);
    // Opened once off camera, to load it and see where it lands.
    const dialog = page.getByRole("dialog", { name: "Codes" });
    await button.first().click();
    await dialog.waitFor();
    await c.ready();
    const { y } = (await dialog.boundingBox())!;
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await c.ready();

    await c.roll();
    await c.wait(450);
    const moving = c.move([bx, by], 900);
    await c.wait(250);
    c.look(
      { zoom: 2.1, at: [bx - 40, by + 60] },
      { zoom: 2.4, at: [bx - 20, by + 60] },
    );
    await moving;
    await c.wait(180);
    await c.click();
    await c.wait(90);
    c.look(
      { zoom: 1.75, at: [558, y + 166] },
      { zoom: 2.12, at: [558, y + 148] },
    );
    await c.wait(620);
    const copy = dialog.getByRole("button", { name: /^Copy / });
    await c.move(await pointIn(copy.first(), 0.95, 0.55), 800);
    await c.wait(140);
    await c.click();
    await c.wait(850);
    await c.move(await pointIn(copy.nth(1), 0.95, 0.55), 550);
    await c.wait(120);
    await c.click();
    await c.wait(850);
    const close = dialog.getByRole("button", { name: "Close" }).last();
    await c.move(await pointIn(close), 700);
    await c.wait(100);
    await c.click();
    await c.wait(60);
    await c.home();
  },
};

/** `Philosophies of Freedom` → `PhilosophiesOfFreedom`. */
function goodKey(name: string) {
  return name
    .replace(/[^A-Za-z ]/g, "")
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
}
