import { mount, unmount, untrack } from "svelte";
import Achievements from "./Achievements.svelte";
import Audit from "./Audit.svelte";
import { audits } from "./audit.svelte.ts";
import Characters from "./Characters.svelte";
import Codes from "./Codes.svelte";
import { teams } from "./endgame/endgame.svelte.ts";
import { whenDrawn } from "./drawn.ts";
import Endgame from "./endgame/Endgame.svelte";
import { TAB_NAMES, type EndgameTab } from "./endgame/tabs.ts";
import { feats } from "./feats.svelte.ts";
import { goals, type Tracking } from "./goals.svelte.ts";
import type { Chain } from "#lib/planner/crafting.js";
import type { Group } from "./live.ts";
import { people } from "./people.svelte.ts";
import Planner from "./Planner.svelte";
import { session, type View } from "./session.ts";
import { tauri } from "./tauri.ts";
import "#lib/ui/tokens.css";
import "./panels.css";
import "./primary.css";
import "./tint.css";

/**
 * Starts the pages in their elements. The shell shows one at a time, and says
 * when the account changed and which page came into view.
 */
export async function start(
  planner: HTMLElement,
  characters: HTMLElement,
  achievements: HTMLElement,
  endgame: HTMLElement,
  audit?: HTMLElement,
  openCharacters?: () => void,
) {
  const props = $state({
    groups: null as Group[] | null,
    readAt: null as number | null,
    chains: [] as Chain[],
    uid: null as number | null,
  });
  /** The goals have arrived, so the planner is there. */
  let planned = $state(false);
  let onScreen = $state(!document.hidden);
  /** Changes with what the shell knows. */
  let seen = $state.raw<View>();

  await Promise.all([
    tauri.event.listen<Tracking>("tracking", ({ payload }) => {
      goals.hear(payload);
      // The site is back.
      if (!payload.goals || payload.offline) return;
      planned = true;
      session.retry();
      if (session.watches(people)) people.retry();
    }),
    tauri.event.listen<[Group[] | null, number | null, number | null, Chain[]?]>("groups", ({ payload }) => {
      if (goals.keeps(payload[0])) return;
      // The third is for the shell.
      [props.groups, props.readAt, , props.chains = []] = payload;
    }),
  ]);
  mount(Planner, { target: planner, props });
  const account = mount(Characters, { target: characters });
  if (audit) {
    mount(Audit, {
      target: audit,
      props: {
        openBuilds(id: string) {
          account.openBuilds(id);
          openCharacters?.();
        },
      },
    });
  }
  mount(Achievements, { target: achievements });
  const teamsShown = $state<{ tab: EndgameTab }>({ tab: "abyss" });
  mount(Endgame, { target: endgame, props: teamsShown });

  // Characters takes two reads, one after the other. Do them before anyone goes
  // there, but after the page they are on, and never for the window over the game.
  const game = tauri.window?.getCurrentWindow().label === "focus";
  document.addEventListener("visibilitychange", () => (onScreen = !document.hidden));
  $effect.root(() => {
    $effect(() => {
      void seen;
      const busy = [people, feats, teams, audits].some(({ state }) => state.loading);
      if (game || !planned || !onScreen || busy) return;
      // The open character's builds follow by themselves.
      return whenDrawn(() => untrack(() => session.ahead(people)));
    });
  });

  return {
    see(view: View) {
      seen = view;
      if (!view.has_key) planned = false;
      props.uid = view.uid;
      goals.connected = view.has_key;
      goals.outdated = view.outdated ?? false;
      session.see(view);
    },
    /** A page came into view. For `endgame`, `tab` says which of its three. */
    look(page: string, tab?: string) {
      if (tab && tab in TAB_NAMES) teamsShown.tab = tab as EndgameTab;
      const source = { characters: people, achievements: feats, endgame: teams, audit: audits }[page];
      if (!source) return;
      session.look(source);
      // Audit reads the Traveler's element from the characters.
      if (source === audits) session.add(people);
    },
    audit: !!audit,
  };
}

/** Each opening gets a fresh list, even before the player connects. */
export function mountCodes(dialog: HTMLDialogElement, game: boolean) {
  const view = mount(Codes, { target: dialog, props: { game, close: () => dialog.close() } });
  dialog.addEventListener("close", () => void unmount(view), { once: true });
  dialog.showModal();
}
