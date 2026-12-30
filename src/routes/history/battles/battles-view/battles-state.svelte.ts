/**
 * The signed-in player's battles, shared by the overview and each mode's page
 * so moving between them doesn't load again.
 */
import { createContext, untrack } from "svelte";
import { page } from "$app/state";
import { loadBattles } from "#lib/app/battles.js";
import { loadTheaterSeasons } from "#lib/app/theater.js";
import type { GameServer } from "#lib/boards/battle-chronicle.js";
import {
  savedServers,
  type SeasonSummary,
} from "#lib/boards/battle-history.js";
import type { Battles } from "#lib/boards/battle-summary.js";
import { addressUrl, readEnum } from "#lib/query-state.js";
import type { Character, CharacterPortraitRef } from "#lib/definitions.js";
import type { TheaterSeason } from "#lib/types/theater.js";
import { replaceQuery } from "#lib/ui/url-pick.js";

type Loaded = {
  account: string;
  battles: Battles;
  theaterSeasons: TheaterSeason[];
  at: Date;
};

export type BattlesState = ReturnType<typeof createBattlesState>;

/** What each mode's season row takes. */
export type SeasonProps = {
  season: SeasonSummary;
  saved: NonNullable<BattlesState["saved"]>;
};

/** Saved teams use Aether's id for both twins. */
export const TRAVELER_ID = 10000005;
const LUMINE_ID = 10000007;

export const [battlesState, setBattlesState] = createContext<BattlesState>();

/** Older seasons still count without the file; only their bosses don't show. */
async function theaterSeasonsOrNone(): Promise<TheaterSeason[]> {
  try {
    return await loadTheaterSeasons();
  } catch (err) {
    console.error("Theater seasons load failed:", err);
    return [];
  }
}

/** Call during component init. */
export function createBattlesState(opts: {
  account: () => string | null;
  signingIn: () => boolean;
  characters: () => Character[];
}) {
  const account = $derived(opts.account());
  const characters = $derived(
    new Map<number, CharacterPortraitRef>(
      opts.characters().map((c) => [c.game_id, c]),
    ),
  );
  let loaded = $state.raw<Loaded | null>(null);
  let failed = $state(false);

  // Another account's battles must not show, not even while this one's load.
  const own = $derived(loaded?.account === account ? loaded : null);
  const servers = $derived(own ? savedServers(own.battles) : []);
  const server = $derived<GameServer>(
    readEnum(addressUrl(page), "server", servers, servers[0] ?? "os_usa"),
  );

  /** Only the newest load may show its result. */
  let latest = 0;
  async function refresh(): Promise<void> {
    const id = account;
    if (!id) return;
    const run = ++latest;
    failed = false;
    try {
      const [battles, theaterSeasons] = await Promise.all([
        loadBattles(id),
        theaterSeasonsOrNone(),
      ]);
      if (run === latest)
        loaded = { account: id, battles, theaterSeasons, at: new Date() };
    } catch (err) {
      if (run !== latest) return;
      console.error("Battles load failed:", err);
      failed = true;
    }
  }

  $effect(() => {
    if (account) untrack(() => void refresh());
    return () => {
      latest += 1;
    };
  });

  return {
    get account() {
      return account;
    },
    get signingIn() {
      return opts.signingIn();
    },
    get failed() {
      return failed;
    },
    get servers() {
      return servers;
    },
    get server() {
      return server;
    },
    /** What to show, or null before it has loaded. */
    get saved() {
      return (
        own && {
          account: own.account,
          at: own.at,
          server,
          battles: own.battles,
          theaterSeasons: own.theaterSeasons,
        }
      );
    },
    /** By game id. One the site doesn't know gets the default picture. */
    character(id: number): CharacterPortraitRef {
      return (
        characters.get(id) ??
        (id === TRAVELER_ID ? characters.get(LUMINE_ID) : undefined) ?? {
          name_id: "",
          name: "Unknown character",
          element: "",
        }
      );
    },
    /** Keeps the picked server in links between these pages. */
    get query() {
      return server === (servers[0] ?? server) ? "" : `?server=${server}`;
    },
    pickServer(next: string) {
      replaceQuery({ server: next === servers[0] ? null : next });
    },
    refresh,
  };
}
