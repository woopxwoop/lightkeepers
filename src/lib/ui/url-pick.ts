/**
 * A pick kept in the address (`?c=`, `?item=`) that opens a drawer or sheet.
 *
 * Opening adds a history entry, so Back closes it. Closing it any other way
 * must step off that entry again: rewriting the address instead would leave
 * two entries for the same list, and a Back press that does nothing.
 */
import { goto, onNavigate } from "$app/navigation";
import { page } from "$app/state";
import { addressUrl, nextSearchPath } from "#lib/query-state.js";

type Patch = Record<string, string | null>;

/** Shallow: no load rerun, scroll and focus stay where they are. */
function write(patch: Patch, replace: boolean, state: App.PageState): void {
  const next = nextSearchPath(addressUrl(page), patch);
  if (!next) return;
  void goto(next, { shallow: true, replace, state, persistState: true });
}

/** Change the query on the current history entry. */
export function replaceQuery(patch: Patch): void {
  write(patch, true, page.state);
}

/** Open a pick on its own history entry. */
export function openPick(patch: Patch): void {
  write(patch, false, { ...page.state, pickPushed: true });
}

/**
 * For effects that seed state from `page.url`: true once per real navigation
 * (the first load included). Stepping off a pick's entry also re-sends
 * `page.url`, unchanged since that navigation, and seeding from it again
 * would undo what the player set since. Call during component init.
 */
export function useArrivals(): () => boolean {
  let arrived = true;
  onNavigate((nav) => {
    if (!nav.shallow) arrived = true;
  });
  return () => {
    const was = arrived;
    arrived = false;
    return was;
  };
}

let steppingBack = false;

/** Close the pick: step off its entry, or drop it from a link opened on it. */
export function closePick(patch: Patch): void {
  if (!page.state.pickPushed) {
    replaceQuery(patch);
    return;
  }
  // The pick stays until the browser has moved; a second Escape must not
  // step back twice.
  if (steppingBack) return;
  steppingBack = true;
  window.addEventListener("popstate", () => (steppingBack = false), {
    once: true,
  });
  history.back();
}
