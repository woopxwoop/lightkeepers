/**
 * The Build Audit's ignored characters, for the page. Call `useIgnored()`
 * during component initialization.
 */

import { fromStore } from "svelte/store";
import { ignoredSync } from "#lib/app/ignored-sync.js";
import { withIgnored } from "#lib/sync/ignored-doc.js";

export type Ignored = {
  readonly ids: ReadonlySet<string>;
  /** False until this account's list is known (or couldn't be read). */
  readonly known: boolean;
  /** What went wrong last: saving a change, or reading the account's list. */
  readonly problem: "save" | "load" | null;
  set(nameId: string, on: boolean): void;
  retry(): void;
};

export function useIgnored(): Ignored {
  const sync = ignoredSync();
  const view = fromStore(sync.view);
  const ids = $derived(new Set(view.current.data));

  /** Later reads don't hide the page again. */
  let knownFor = $state<string | null | undefined>(undefined);
  $effect(() => {
    const { ready, status, rev, dirty, account } = view.current;
    if (ready && (status !== "loading" || rev !== null || dirty)) {
      knownFor = account;
    }
  });

  return {
    get ids() {
      return ids;
    },
    get known() {
      return view.current.ready && knownFor === view.current.account;
    },
    get problem() {
      const { account, error, dirty, status } = view.current;
      if (error === null) return null;
      if (account === null || dirty) return "save";
      return status === "offline" ? "load" : null;
    },
    set(nameId, on) {
      void sync.commit(withIgnored(view.current.data, nameId, on));
    },
    retry() {
      // Signed in, a read that works also sends what is unsent.
      if (view.current.account === null) void sync.commit(view.current.data);
      else void sync.refresh();
    },
  };
}
