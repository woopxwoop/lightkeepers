/**
 * The app window or its stand-in in a browser, with a pretend app behind it. Add these to
 * the address: `?state=` with one of STATES, `&page=` with a header button's value,
 * such as `characters` or `stygian`, and `&game` for the view over the game.
 */
import page from "@window/index.html?raw";
import type { Picks } from "../src/endgame/endgame.ts";
import type { Edit, LiveGoal, Selection } from "../src/live.ts";
import type { CharacterAnalyticsMode } from "#lib/definitions.js";
import furina from "./furina.json";
import stygian from "./stygian-usage.json";
import abyss from "./abyss-usage.json";
import achievements from "./achievements.json";
import { BUILDS, CHAINS, characters, endgame, goalFor, GROUPS } from "./data.ts";

const STATES = [
  "ready", "planned", "no-roster", "no-key", "connecting", "disconnected", "offline", "outdated", "offline-empty", "loading",
  "builds-fail", "kit-fail", "usage-fail", "edit-fail",
] as const;
const asked = new URLSearchParams(location.search);
const state = STATES.find((name) => name === asked.get("state")) ?? "ready";
const has_key = !["no-key", "connecting", "disconnected"].includes(state);
const hasRoster = state !== "no-roster";

const heard: Record<string, ((event: { payload: unknown }) => void)[]> = {};
const emit = (name: string, payload: unknown) =>
  heard[name]?.forEach((hear) => hear({ payload: structuredClone(payload) }));
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

let goals: LiveGoal[] = [goalFor("a", "Nahida"), goalFor("b", "Neuvillette")];
if (state === "planned") goals.push(goalFor("c", "Furina"));
let selection: Selection = { scope: "starred" };
let edits = 0;
let calls = 0;
const losesSite = state === "offline" || state === "outdated";
const offline = () => losesSite && calls > 0;

function tracking() {
  const down = state === "offline-empty" || offline();
  if (losesSite && !down && (asked.get("page") ?? "planner") === "planner") {
    calls++;
    setTimeout(tracking, 200);
  }
  emit("tracking", {
    goals: down ? null : goals,
    selection,
    note: down ? "Couldn't load goals." : "",
    offline: down,
    edits,
  });
  emit("groups", [!has_key || !hasRoster ? null : state === "offline-empty" ? [] : GROUPS, null, null, CHAINS]);
}

const view = {
  capture: { kind: hasRoster ? "waiting" : "listening" },
  roster: hasRoster && has_key
    ? { uid: 600000001, characters: 28, weapons: 210, artifacts: 1400, synced_at: Math.floor(Date.now() / 1000) - 300 }
    : null,
  skipped: false,
  queued: false,
  status: { kind: "idle" },
  has_key,
  outdated: state === "outdated",
  disconnected: state === "disconnected",
  uid: has_key ? 600000001 : null,
  battles: { ask: false, on: false, error: null },
  connecting: state === "connecting",
  connect_error: null,
};

const commands: Record<string, (args: never) => unknown> = {
  view: () => ({ view, version: "0.0.0", dev_site: "preview", update: "idle", startup: false, can_start_up: true }),
  controls: () => emit("controls", ["Alt+L", true, "", true, false]),
  tracking: ({ selection: next }: { selection: Selection | null }) => {
    selection = next ?? selection;
    if (has_key) setTimeout(tracking, 50);
  },
  characters: async () => {
    if (state === "loading") await wait(1e9);
    await wait(100);
    if (state === "offline-empty" || offline()) throw "Couldn't reach Lightkeepers.";
    calls++;
    // Offline and outdated lose the site after the first read.
    if (losesSite) setTimeout(tracking, 200);
    return characters(hasRoster);
  },
  endgame: async ({ picks }: { picks: Picks | null }) => {
    if (state === "loading") await wait(1e9);
    await wait(picks ? 400 : 100);
    if (state === "offline-empty" || offline()) throw "Couldn't reach Lightkeepers.";
    calls++;
    if (losesSite) setTimeout(tracking, 200);
    return endgame(hasRoster, picks);
  },
  achievements: async () => {
    if (state === "loading") await wait(1e9);
    await wait(100);
    if (state === "offline-empty" || offline()) throw "Couldn't reach Lightkeepers.";
    calls++;
    if (losesSite) setTimeout(tracking, 200);
    return { achievements: hasRoster ? achievements : null };
  },
  character_kit: async ({ id }: { id: string }) => {
    await wait(150);
    if (state === "kit-fail") throw "Couldn't reach Lightkeepers.";
    return id === furina.name_id ? furina : null;
  },
  character_analytics: async ({ id, mode }: { id: string; mode: CharacterAnalyticsMode }) => {
    await wait(150);
    if (state === "usage-fail") throw "Couldn't reach Lightkeepers.";
    if (id !== furina.name_id) return { nameId: id, mode, usage: [], teams: [], bossClears: [] };
    return { stygian, abyss }[mode];
  },
  character_builds: async ({ id }: { id: string }) => {
    console.info("read builds", id);
    await wait(100);
    if (state === "builds-fail") throw "Couldn't reach Lightkeepers.";
    return BUILDS[id] ?? null;
  },
  goal_choices: () =>
    characters(hasRoster).characters.flatMap(({ name, owned, icon, goals }) =>
      goals.map(({ item }) => ({ kind: "character", item, name, owned, icon })),
    ),
  edit_goal: async ({ edit }: { edit: Edit }) => {
    await wait(200);
    if (state === "edit-fail" && edit.edit === "target") {
      setTimeout(tracking, 100);
      throw [++edits, "Couldn't change this goal. Try again."];
    }
    if (edit.edit === "add") goals = [...goals, goalFor(edit.id, edit.item)];
    if (edit.edit === "remove") goals = goals.filter(({ id }) => id !== edit.id);
    if (edit.edit === "star")
      goals = goals.map((goal) => (goal.id === edit.id ? { ...goal, starred: edit.starred } : goal));
    if (edit.edit === "target")
      goals = goals.map((goal) => (goal.id === edit.id ? { ...goal, target: edit.target } : goal));
    edits++;
    setTimeout(tracking, 100);
    return edits;
  },
};

Object.assign(window, {
  __TAURI__: {
    core: { invoke: async (name: string, args: never) => structuredClone(await commands[name]?.(args)) },
    event: {
      listen: async (name: string, hear: (event: { payload: unknown }) => void) => {
        (heard[name] ??= []).push(hear);
        return () => {};
      },
    },
    window: {
      getCurrentWindow: () => ({ label: asked.has("game") ? "focus" : "main", close() {}, minimize() {} }),
    },
  },
});

const shell = new DOMParser().parseFromString(page, "text/html");
for (const link of shell.querySelectorAll("link")) {
  // The pages bring their own styles here.
  if (!link.getAttribute("href")!.startsWith("pages/")) document.head.append(link);
}
document.body.replaceWith(shell.body);
await import("@window/main.js" as string);
emit("resin", { value: 146, next_at: null, at: null });
const tab = asked.get("page");
if (tab) document.querySelector<HTMLButtonElement>(`header [value="${tab}"]`)?.click();
