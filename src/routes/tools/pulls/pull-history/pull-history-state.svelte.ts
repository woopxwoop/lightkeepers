/**
 * The signed-in player's pull histories on the Pulls page: loading them, which
 * game account is shown, and reloading after an import.
 */
import { untrack } from "svelte";
import { loadPullHistories } from "#lib/app/pulls.js";
import type { PullHistory } from "#lib/pulls/pull-history.js";
import {
  loadPullItems,
  type PullCharacter,
  type PullItems,
} from "#lib/pulls/pull-items.js";

type Loaded = { account: string; histories: PullHistory[]; items: PullItems };

export type PullHistoryState = ReturnType<typeof usePullHistory>;

/** Call during component init. */
export function usePullHistory(opts: {
  account: () => string | null;
  /** Nothing loads until the history is on screen. */
  active: () => boolean;
  characters: () => readonly PullCharacter[];
}) {
  const account = $derived(opts.account());
  let loaded = $state.raw<Loaded | null>(null);
  let failed = $state(false);
  let picked = $state("");
  let importing = $state(false);

  // Another account's pulls must not show, not even while this one's load.
  const own = $derived(loaded?.account === account ? loaded : null);
  const current = $derived(
    own?.histories.find((history) => history.uid === picked) ??
      own?.histories[0] ??
      null,
  );

  /** Only the newest load may show its result. */
  let latest = 0;
  async function refresh(): Promise<void> {
    const id = account;
    if (!id) return;
    const run = ++latest;
    failed = false;
    try {
      const [histories, items] = await Promise.all([
        loadPullHistories(id),
        loadPullItems(opts.characters()),
      ]);
      if (run === latest) loaded = { account: id, histories, items };
    } catch (err) {
      if (run !== latest) return;
      console.error("Pull history load failed:", err);
      failed = true;
    }
  }

  $effect(() => {
    // An import started for one account must not go on for the next.
    if (!account) importing = false;
    if (account && opts.active()) untrack(() => void refresh());
    return () => {
      latest += 1;
      importing = false;
    };
  });

  return {
    get account() {
      return account;
    },
    get failed() {
      return failed;
    },
    get items() {
      return own?.items ?? null;
    },
    get uids() {
      return own?.histories.map((history) => history.uid) ?? [];
    },
    /** The game account on screen. Null when there are no pulls. */
    get current() {
      return current;
    },
    get importing() {
      return importing;
    },
    set importing(open: boolean) {
      importing = open;
    },
    characters: opts.characters,
    pick(uid: string) {
      picked = uid;
    },
    refresh,
  };
}
