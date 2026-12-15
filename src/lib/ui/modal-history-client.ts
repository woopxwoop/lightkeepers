/** The app's one {@link createModalHistory}, on the real browser history. */
import { browser } from "$app/env";
import { goto } from "$app/navigation";
import { navigating, page } from "$app/state";
import { createModalHistory, type HistoryMark } from "./modal-history.js";

const DEPTH = "lk:modal-depth";
const RUN = "lk:modal-run";
const BEYOND = "lk:modal-beyond";

/**
 * The marked entry copies SvelteKit's own `history.state`, so the router sees
 * both entries as the same page and ignores moves between them: no load, no
 * scroll change. Called on the prototype because the dev build wraps the
 * instance methods in a warning about bypassing the router, which is the point.
 */
function write(method: "pushState" | "replaceState", mark: HistoryMark): void {
  const { depth, run, beyond } = mark;
  History.prototype[method].call(
    history,
    { ...history.state, [DEPTH]: depth, [RUN]: run, [BEYOND]: beyond },
    "",
  );
}

function create() {
  const modalHistory = createModalHistory({
    push: (mark) => write("pushState", mark),
    mark: (mark) => write("replaceState", mark),
    read: () => ({
      depth: Number(history.state?.[DEPTH] ?? 0),
      run: String(history.state?.[RUN] ?? ""),
      beyond: Number(history.state?.[BEYOND] ?? 0),
    }),
    newRun: () => Math.random().toString(36).slice(2),
    go: (delta) => history.go(delta),
    href: () => location.href,
    setAddress: (href) =>
      void goto(href, { shallow: true, replace: true, state: page.state }),
    navigating: () => navigating.to !== null,
    defer: (run, ms) => void setTimeout(run, ms),
  });

  window.addEventListener("popstate", modalHistory.onPop);
  window.addEventListener(
    "click",
    (event) => {
      if (event.button || event.metaKey || event.ctrlKey) return;
      if (event.shiftKey || event.altKey) return;
      const link =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>("a[href]")
          : null;
      if (!link || link.hasAttribute("download")) return;
      if (link.target && link.target !== "_self") return;
      modalHistory.onLink();
    },
    { capture: true },
  );
  return modalHistory;
}

/** Null on the server; modals only open in the browser. */
export const modalHistory = browser ? create() : null;
