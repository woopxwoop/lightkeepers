/** Made-up state for the account switcher prototype. Nothing is stored. */
import { getCharacterPortrait } from "#lib/utils.js";

export type Server = "os_usa" | "os_euro" | "os_asia" | "os_cht";

/** One account per server, always listed in this order. */
export const SERVERS: { id: Server; label: string; short: string }[] = [
  { id: "os_usa", label: "America", short: "NA" },
  { id: "os_euro", label: "Europe", short: "EU" },
  { id: "os_asia", label: "Asia", short: "AS" },
  { id: "os_cht", label: "TW, HK, MO", short: "TW" },
];

export type GameAccount = {
  id: string;
  /** Null for a player's only account, until they add another. */
  server: Server | null;
  characters: number;
  /** The in-game profile picture; null until the desktop app has sent it. */
  portrait: string | null;
};

export type Player = "one" | "several";

/** What the switcher is showing. */
export type View = "list" | "place" | "add" | "manage" | "move";

const serverOf = (account: GameAccount) =>
  SERVERS.find((s) => s.id === account.server);

export const labelOf = (account: GameAccount) =>
  serverOf(account)?.label ?? "Your account";

export const shortOf = (account: GameAccount) => serverOf(account)?.short ?? "";

const account = (
  id: string,
  server: Server | null,
  characters: number,
  nameId?: string,
): GameAccount => ({
  id,
  server,
  characters,
  portrait: nameId ? getCharacterPortrait(nameId) : null,
});

const samples: Record<Player, () => GameAccount[]> = {
  one: () => [account("main", null, 41, "Furina")],
  several: () => [
    account("main", "os_usa", 41, "Furina"),
    account("europe", "os_euro", 23, "Hutao"),
    account("asia", "os_asia", 9),
  ],
};

type Dialog = { kind: "delete" | "switch"; id: string } | null;

export function createAccounts(player: Player) {
  let list = $state(samples[player]());
  let openId = $state("main");
  /** Opens first in new tabs and on new devices. */
  let defaultId = $state("main");
  let unsaved = $state(false);
  let dialog = $state<Dialog>(null);
  let added = 0;

  const open = $derived(list.find((a) => a.id === openId) ?? list[0]);
  const sorted = $derived([
    ...SERVERS.flatMap(({ id }) => list.filter((a) => a.server === id)),
    ...list.filter((a) => a.server === null),
  ]);
  const free = $derived(
    SERVERS.filter(({ id }) => !list.some((a) => a.server === id)),
  );

  function openNow(id: string) {
    unsaved = false;
    openId = id;
  }

  /** Open another account, asking first when edits would be lost. */
  function switchTo(id: string) {
    if (id === openId) return;
    if (unsaved) dialog = { kind: "switch", id };
    else openNow(id);
  }

  return {
    get list() {
      return sorted;
    },
    get open() {
      return open;
    },
    get several() {
      return list.length > 1;
    },
    get defaultId() {
      return defaultId;
    },
    set defaultId(next) {
      defaultId = next;
    },
    /** Servers without an account yet. */
    get free() {
      return free;
    },
    get unsaved() {
      return unsaved;
    },
    set unsaved(next) {
      unsaved = next;
    },
    get dialog() {
      return dialog;
    },
    set dialog(next) {
      dialog = next;
    },
    find: (id: string) => list.find((a) => a.id === id),
    switchTo,
    openNow,
    /** The first step of adding: a first account's server may be unknown. */
    addView: (): View =>
      list.some((a) => a.server === null) ? "place" : "add",
    /** `first` is the server of the only account, if it had none until now. */
    add(server: Server, first: Server | null) {
      const unset = list.find((a) => a.server === null);
      if (unset) unset.server = first;
      // Not the server: an account can move, and its old server be added again.
      const id = `added-${++added}`;
      list.push({ id, server, characters: 0, portrait: null });
      switchTo(id);
    },
    setServer(id: string, server: Server) {
      const found = list.find((a) => a.id === id);
      if (!found || found.server === server) return;
      found.server = server;
      // The picture belongs to the old server's game account.
      found.portrait = null;
    },
    remove(id: string) {
      if (id === defaultId) return;
      list = list.filter((a) => a.id !== id);
      if (id === openId) openNow(defaultId);
    },
  };
}

export type Accounts = ReturnType<typeof createAccounts>;
