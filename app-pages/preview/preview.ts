/**
 * The app window or its stand-in in a browser, with a pretend app behind it. Add these to
 * the address: `?state=` with one of STATES, `&page=` with a header button's value,
 * such as `characters` or `stygian`, `&game` for the view over the game, and `&slow=2000`
 * for how long saving a goal takes.
 */
import page from "@window/index.html?raw";
import { sampleAudit } from "./audit.ts";
import type { Picks } from "../src/endgame/endgame.ts";
import type { Edit, LiveGoal, Selection } from "../src/live.ts";
import type { CharacterAnalyticsMode } from "#lib/definitions.js";
import furina from "./furina.json";
import stygian from "./stygian-usage.json";
import abyss from "./abyss-usage.json";
import achievements from "./achievements.json";
import { BUILDS, CHAINS, characters, endgame, goalFor, GROUPS } from "./data.ts";

const STATES = [
  "on-track", "audit-fail",
  "ready", "planned", "no-roster", "no-key", "connecting", "disconnected", "offline", "outdated", "offline-empty", "loading",
  "builds-fail", "kit-fail", "usage-fail", "edit-fail", "edit-offline",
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
else if (asked.get("page") === "audit") goals = [goalFor("a", "Nahida")];
const ignored = new Set(["Noel", "Diona"]);
let selection: Selection = { scope: "starred" };
let edits = 0;
let calls = 0;
/** As the app keeps it: when the site last answered with goals. */
let read_at: number | null = null;
const losesSite = state === "offline" || state === "outdated";
let dropped = false;
const offline = () => dropped || (losesSite && calls > 0);

function tracking() {
  const down = state === "offline-empty" || offline();
  if (losesSite && !down && (asked.get("page") ?? "planner") === "planner") {
    calls++;
    setTimeout(tracking, 200);
  }
  // A removed goal can't stay open.
  const { scope } = selection;
  if (scope === "goal" && !goals.some(({ id }) => id === (selection as { goal: string }).goal))
    selection = { scope: "starred" };
  if (!down) read_at = Math.floor(Date.now() / 1000);
  emit("tracking", {
    goals: down ? null : goals,
    selection,
    note: down ? "Couldn't load goals." : "",
    offline: down,
    edits,
    read_at,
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
    if (next) selection = next;
    if (has_key) emit("tracking", { goals: null, selection, note: "Loading goals...", offline: false, edits, read_at });
    if (next && has_key) {
      // The app forgets its materials until it has read the goals again.
      emit("groups", [hasRoster ? [] : null, null, null, []]);
    }
    if (has_key) setTimeout(tracking, 50);
  },
  audit: async () => {
    if (state === "loading") await wait(1e9);
    await wait(100);
    if (state === "offline-empty" || state === "audit-fail" || offline()) throw "Couldn't reach Lightkeepers.";
    calls++;
    if (losesSite) setTimeout(tracking, 200);
    return sampleAudit(hasRoster, state === "on-track", goals, ignored);
  },
  set_audit_ignored: async ({ id, ignored: on }: { id: string; ignored: boolean }) => {
    await wait(100);
    if (state === "edit-fail" || offline()) throw "Couldn't save.";
    if (on) ignored.add(id);
    else ignored.delete(id);
    return { ok: true };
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
    if (id === "Neuvillette" && asked.get("page") === "audit") {
      const prefix = "https://api.lightkeepers.moe/genshin/ui/UI_SkillIcon_Skill_";
      return {
        title: "Ordainer of Inexorable Judgment", builds: null, outdated: false, constellations: [],
        skills: { normal: prefix + "A_Catalyst_MD.webp", skill: prefix + "S_Neuvillette_01.webp", burst: prefix + "E_Neuvillette_01.webp" },
      };
    }
    return BUILDS[id] ?? null;
  },
  goal_choices: () =>
    characters(hasRoster).characters.flatMap(({ name, owned, icon, goals }) =>
      goals.map(({ item }) => ({ kind: "character", item, name, owned, icon })),
    ),
  edit_goal: async ({ edit }: { edit: Edit }) => {
    await wait(Number(asked.get("slow") ?? 200));
    if (state === "edit-offline") {
      dropped = true;
      setTimeout(tracking, 100);
      throw [++edits, "Couldn't change this goal. Try again."];
    }
    if (state === "edit-fail" && (edit.edit === "target" || edit.edit === "audit")) {
      setTimeout(tracking, 100);
      throw [++edits, "Couldn't change this goal. Try again."];
    }
    if (edit.edit === "audit") {
      for (const id of edit.ids) {
        if (!ignored.has(id) && !goals.some(g => g.item === id)) goals.push(goalFor("audit-" + id, id));
      }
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
